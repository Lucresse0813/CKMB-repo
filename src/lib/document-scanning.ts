import type { CV } from "@techstark/opencv-js";

export type ScanPoint = { x: number; y: number };
export type ScanFilter = "original" | "enhanced" | "grayscale" | "black-white";

type OpenCVRuntime = CV & { onRuntimeInitialized?: () => void };
let openCvPromise: Promise<OpenCVRuntime> | undefined;

function openCV() {
  if (!openCvPromise) {
    openCvPromise = (async () => {
      const imported = await import("@techstark/opencv-js");
      const cvModule = (imported as unknown as {
        default: OpenCVRuntime | Promise<OpenCVRuntime>;
      }).default;
      if (cvModule instanceof Promise) return cvModule;
      if (typeof cvModule.Mat === "function") return cvModule;
      return new Promise<OpenCVRuntime>((resolve) => {
        cvModule.onRuntimeInitialized = () => resolve(cvModule);
      });
    })();
  }
  return openCvPromise;
}

function orderCorners(points: ScanPoint[]) {
  const sum = (point: ScanPoint) => point.x + point.y;
  const difference = (point: ScanPoint) => point.x - point.y;
  return [
    points.reduce((best, point) => sum(point) < sum(best) ? point : best),
    points.reduce((best, point) => difference(point) > difference(best) ? point : best),
    points.reduce((best, point) => sum(point) > sum(best) ? point : best),
    points.reduce((best, point) => difference(point) < difference(best) ? point : best),
  ];
}

export async function detectDocumentCorners(image: HTMLImageElement): Promise<ScanPoint[] | null> {
  const cv = await openCV();
  const source = cv.imread(image);
  const scaled = new cv.Mat();
  const gray = new cv.Mat();
  const blurred = new cv.Mat();
  const edges = new cv.Mat();
  const threshold = new cv.Mat();
  const candidates: Array<{ area: number; points: ScanPoint[] }> = [];
  const scale = Math.min(1, 1000 / Math.max(source.cols, source.rows));

  try {
    cv.resize(source, scaled, new cv.Size(0, 0), scale, scale, cv.INTER_AREA);
    cv.cvtColor(scaled, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);
    cv.Canny(blurred, edges, 45, 135);
    cv.threshold(blurred, threshold, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);

    for (const mask of [edges, threshold]) {
      const maskContours = new cv.MatVector();
      const maskHierarchy = new cv.Mat();
      try {
        cv.findContours(mask, maskContours, maskHierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
        const ranked = Array.from({ length: maskContours.size() }, (_, index) => {
          const contour = maskContours.get(index);
          return { contour, area: cv.contourArea(contour) };
        }).sort((a, b) => b.area - a.area);

        let inspected = 0;
        for (const { contour, area } of ranked) {
          try {
            if (inspected < 25) {
              const perimeter = cv.arcLength(contour, true);
              const approximation = new cv.Mat();
              try {
                cv.approxPolyDP(contour, approximation, perimeter * 0.02, true);
                if (
                  approximation.rows === 4 &&
                  area > scaled.cols * scaled.rows * 0.06 &&
                  cv.isContourConvex(approximation)
                ) {
                  const values = approximation.data32S;
                  const points = orderCorners([
                    { x: values[0] / scaled.cols, y: values[1] / scaled.rows },
                    { x: values[2] / scaled.cols, y: values[3] / scaled.rows },
                    { x: values[4] / scaled.cols, y: values[5] / scaled.rows },
                    { x: values[6] / scaled.cols, y: values[7] / scaled.rows },
                  ]);
                  candidates.push({ area, points });
                }
              } finally {
                approximation.delete();
              }
            }
          } finally {
            contour.delete();
          }
          inspected += 1;
        }
      } finally {
        maskContours.delete();
        maskHierarchy.delete();
      }
    }

    return candidates.sort((a, b) => b.area - a.area)[0]?.points || null;
  } finally {
    source.delete();
    scaled.delete();
    gray.delete();
    blurred.delete();
    edges.delete();
    threshold.delete();
  }
}

export async function renderScannedDocument(
  image: HTMLImageElement,
  corners: ScanPoint[],
  filter: ScanFilter,
): Promise<{ blob: Blob; width: number; height: number }> {
  const cv = await openCV();
  const input = cv.imread(image);
  const source = new cv.Mat();
  const warped = new cv.Mat();
  const output = new cv.Mat();
  const maxDimension = 3500;
  const scale = Math.min(1, maxDimension / Math.max(input.cols, input.rows));

  try {
    if (corners.length !== 4) {
      throw new Error("Select all four corners of the document before processing.");
    }
    const crosses = corners.map((point, index) => {
      const next = corners[(index + 1) % 4];
      const afterNext = corners[(index + 2) % 4];
      return (next.x - point.x) * (afterNext.y - next.y) -
        (next.y - point.y) * (afterNext.x - next.x);
    });
    const polygonArea = Math.abs(corners.reduce((area, point, index) => {
      const next = corners[(index + 1) % 4];
      return area + point.x * next.y - next.x * point.y;
    }, 0)) / 2;
    if (crosses.some((cross) => cross <= 0.0001) || polygonArea < 0.02) {
      throw new Error("Keep the four crop corners in order and around the document.");
    }
    cv.resize(input, source, new cv.Size(0, 0), scale, scale, cv.INTER_AREA);
    const points = corners.map((point) => ({
      x: Math.max(0, Math.min(source.cols - 1, point.x * source.cols)),
      y: Math.max(0, Math.min(source.rows - 1, point.y * source.rows)),
    }));
    const [topLeft, topRight, bottomRight, bottomLeft] = points;
    const distance = (first: ScanPoint, second: ScanPoint) =>
      Math.hypot(first.x - second.x, first.y - second.y);
    let width = Math.max(distance(topLeft, topRight), distance(bottomLeft, bottomRight));
    let height = Math.max(distance(topLeft, bottomLeft), distance(topRight, bottomRight));
    const outputScale = Math.min(1, maxDimension / Math.max(width, height));
    width = Math.max(1, Math.round(width * outputScale));
    height = Math.max(1, Math.round(height * outputScale));

    const sourceCoordinates = points.flatMap((point) => [point.x, point.y]);
    const srcPoints = cv.matFromArray(4, 1, cv.CV_32FC2, sourceCoordinates);
    const dstPoints = cv.matFromArray(4, 1, cv.CV_32FC2, [
        0, 0,
        width - 1, 0,
        width - 1, height - 1,
        0, height - 1,
    ]);
    const transform = cv.getPerspectiveTransform(srcPoints, dstPoints);
    try {
      cv.warpPerspective(
        source,
        warped,
        transform,
        new cv.Size(width, height),
        cv.INTER_CUBIC,
        cv.BORDER_REPLICATE,
      );
    } finally {
      srcPoints.delete();
      dstPoints.delete();
      transform.delete();
    }

    if (filter === "grayscale" || filter === "black-white") {
      cv.cvtColor(warped, output, cv.COLOR_RGBA2GRAY);
      if (filter === "black-white") {
        const binary = new cv.Mat();
        try {
          cv.adaptiveThreshold(
            output,
            binary,
            255,
            cv.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv.THRESH_BINARY,
            31,
            12,
          );
          binary.copyTo(output);
        } finally {
          binary.delete();
        }
      }
    } else if (filter === "enhanced") {
      const rgb = new cv.Mat();
      const lab = new cv.Mat();
      const channels = new cv.MatVector();
      const background = new cv.Mat();
      const normalizedLight = new cv.Mat();
      const enhancedLight = new cv.Mat();
      try {
        cv.cvtColor(warped, rgb, cv.COLOR_RGBA2RGB);
        cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
        cv.split(lab, channels);
        const light = channels.get(0);
        try {
          cv.GaussianBlur(light, background, new cv.Size(0, 0), 25);
          cv.divide(light, background, normalizedLight, 220, cv.CV_8U);
          cv.equalizeHist(normalizedLight, enhancedLight);
          channels.set(0, enhancedLight);
          cv.merge(channels, lab);
          cv.cvtColor(lab, rgb, cv.COLOR_Lab2RGB);
          cv.cvtColor(rgb, output, cv.COLOR_RGB2RGBA);
        } finally {
          light.delete();
        }
      } finally {
        rgb.delete();
        lab.delete();
        channels.delete();
        background.delete();
        normalizedLight.delete();
        enhancedLight.delete();
      }
    } else {
      warped.copyTo(output);
    }

    const canvas = document.createElement("canvas");
    cv.imshow(canvas, output);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error("Could not encode the scanned image.")),
        "image/jpeg",
        0.96,
      );
    });
    return { blob: await withJpegDensity(blob, 240), width, height };
  } finally {
    input.delete();
    source.delete();
    warped.delete();
    output.delete();
  }
}

export async function withJpegDensity(blob: Blob, dpi: number) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return blob;

  let offset = 2;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segmentLength = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segmentLength < 2 || offset + 2 + segmentLength > bytes.length) break;
    const isJfif =
      marker === 0xe0 &&
      bytes[offset + 4] === 0x4a &&
      bytes[offset + 5] === 0x46 &&
      bytes[offset + 6] === 0x49 &&
      bytes[offset + 7] === 0x46 &&
      bytes[offset + 8] === 0;
    if (isJfif) {
      bytes[offset + 11] = 1;
      bytes[offset + 12] = (dpi >> 8) & 0xff;
      bytes[offset + 13] = dpi & 0xff;
      bytes[offset + 14] = (dpi >> 8) & 0xff;
      bytes[offset + 15] = dpi & 0xff;
      return new Blob([bytes], { type: "image/jpeg" });
    }
    offset += 2 + segmentLength;
  }

  const segment = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x02, 0x01,
    (dpi >> 8) & 0xff, dpi & 0xff,
    (dpi >> 8) & 0xff, dpi & 0xff,
    0x00, 0x00,
  ]);
  const result = new Uint8Array(bytes.length + segment.length);
  result.set(bytes.subarray(0, 2), 0);
  result.set(segment, 2);
  result.set(bytes.subarray(2), 2 + segment.length);
  return new Blob([result], { type: "image/jpeg" });
}
