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

For a new Supabase project, apply `supabase/schema.sql`, then `supabase/shared-admin-records-migration.sql`, `supabase/qr-checkpoint-scanning-migration.sql`, and `supabase/client-transportation-report-migration.sql` before deploying the application. For an existing project, apply the existing account-limit and QR-expiration migrations, then `supabase/shared-admin-records-migration.sql`, `supabase/qr-checkpoint-scanning-migration.sql`, and `supabase/client-transportation-report-migration.sql`. The QR checkpoint migration installs checkpoint roles, scan logs, notifications, role-based row/storage security, and fixed 24-hour session enforcement. The transportation/report migration preserves existing Board Feet values, adds shipment fields and units, and creates the protected email activity log.

For an existing project that already applied the QR checkpoint migration, also run `supabase/fix-client-storage-file-access.sql` once. It corrects the storage policies so administrators can preview and download uploaded client documents.

Existing accounts are promoted to administrators when the new migration runs. On a brand-new project with no existing administrator, first use Supabase Authentication to invite the initial administrator, then assign that invited account once in the SQL Editor:

```sql
update public.profiles
set role = 'admin', checkpoint_id = null
where id = (
  select id from auth.users
  where email = 'admin@example.com'
  order by created_at desc
  limit 1
);
```

Replace the example email with the invited administrator's address. After that bootstrap, invite and manage all other accounts in **Dashboard → Staff & Access**. Configure Supabase Auth email delivery and the allowed redirect URL for `/auth/callback`; invitation links open the password-setup page. The server requires `SUPABASE_SERVICE_ROLE_KEY` for administrator invitations and staff listing. Keep this key server-side and never prefix it with `NEXT_PUBLIC_`. Account registration through the public sign-in page is disabled, and only administrators can grant roles.

The private `client-files` bucket continues to serve files associated with shared client records. Client profiles and documents remain administrator-only; checkpoint personnel receive only the minimal scan result. Checkpoint users must be assigned an active checkpoint. Successful, invalid, and immediately repeated scans are timestamped by the database; only successful scans notify administrators. Notifications use Supabase Realtime when enabled and are also loaded when the dashboard opens.

Administrator and checkpoint accounts use persistent Supabase Auth cookies with a fixed 24-hour deadline measured from the server-side Auth session creation time; token refresh does not extend that deadline. Protected pages, APIs, and row-level security revalidate the deadline on the server. In **Dashboard → Staff & Access**, administrators can activate or deactivate accounts; deactivation immediately revokes the account's Auth sessions. Reactivated users must sign in again. An administrator cannot deactivate their own account, and the database prevents removal of the last active administrator.

The client profile includes transportation details and Board Feet/Cubic Meter quantities. Administrators can preview or download an A4 client report; uploaded JPEG/PNG images and PDF documents are appended as supporting pages. Uploads are limited to JPEG, PNG, or PDF files up to 10 MB each; report generation accepts up to 16 MB combined source files. The report and email API routes require a valid administrator session and read private files from the protected `client-files` bucket.

Email delivery uses the Gmail API over HTTPS. In Google Cloud, enable the Gmail API, configure OAuth consent and an OAuth client, and authorize the `https://www.googleapis.com/auth/gmail.send` scope with offline access to obtain a refresh token. Configure these server-only variables in `.env.local` for local testing and in the Vercel project settings for production: `GMAIL_USER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN`. The OAuth account must match `GMAIL_USER`. Never use a `NEXT_PUBLIC_` prefix or commit the secret values. Gmail must accept the message before the UI reports success; attempts are recorded in `client_email_activity_log`. OAuth apps left in Google’s testing mode may have refresh tokens expire after seven days.

The checkpoint scanner uses the device's rear camera through `@zxing/browser`. Camera capture requires browser permission and a secure context (HTTPS, or localhost during development); use a current mobile browser. QR values are validated on the server against active, unexpired tokens—the QR itself does not contain client details.

The client form supports front/rear camera selection for profile photos and rear-camera photo capture for documents. Camera previews preserve the stream's aspect ratio, and captures use the native video-frame dimensions without upscaling or resizing. Existing photo and document uploads remain available when camera access is unavailable.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
