This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Supabase setup

For a new Supabase project, apply `supabase/schema.sql`. For an existing project, apply the migrations in order, including `supabase/shared-admin-records-migration.sql` after the existing account-limit and QR-expiration migrations. This migration shares clients and related files across authenticated administrator accounts, adds the administrator activity log, updates row/storage security policies, and enables Supabase Realtime for client, document, and QR-token changes.

The dashboard treats authenticated accounts as administrators, matching the existing account model. Keep administrator authentication enabled; the private `client-files` bucket only serves files associated with shared client records. Camera capture requires browser permission and a secure context (HTTPS, or localhost during development); file uploads remain available when camera access is unavailable.

The client form also provides front/rear camera selection and a document scanner. OpenCV.js is loaded only when scanning starts and processes images locally for edge detection, perspective correction, manual crop adjustment, and color/grayscale/black-and-white filters. Scans can be saved as images or combined into a PDF. Exported images retain their captured pixel dimensions (processing does not upscale them) and carry 240-DPI metadata; PDF page dimensions are calculated from those pixels at 240 DPI, so scan detail still depends on the camera's actual resolution.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
