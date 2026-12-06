# H.B. Institute CRM

Responsive CRM for managing inquiries, students, attendance, fees, batches, faculty, session logs, and assignments. The client is a React app backed by Firebase Authentication and Cloud Firestore.

## Course catalog

Use the **Courses** section in the app to add courses, rename them, or archive and restore them. The catalog is shared through Cloud Firestore and feeds the course selectors in inquiry, student, assignment, and session forms. The `COURSES` constant in `src/constants/options.js` is the starter catalog used to initialize Firestore when no saved courses exist; after initialization, Firestore is the live source of truth. Archiving a course removes it from new selections while preserving the course names on existing records.

## Run locally

Requirements: Node.js 18 or newer and npm.

```sh
npm install
npm start
```

The development server opens at `http://localhost:3000`.

## Firebase setup

The app currently connects to the `hbinstitute-crm` Firebase project using the configuration in `src/config/firebase.js`.

1. Enable Google as a sign-in provider in Firebase Authentication and add each deployment domain to the authorized domains list.
2. Create a Cloud Firestore database for the project.
3. Deploy the signed-in-only rules before using real student or fee records:

   ```sh
   npx firebase-tools deploy --only firestore:rules
   ```

The rules allow authenticated institute users to share CRM records. They do not restrict access to a specific email domain or user list; add an institute account allowlist before enabling access for a broad set of Google accounts.

## Build and deploy

```sh
npm run build
npx firebase-tools deploy --only hosting
```

`firebase.json` serves the production build and routes app URLs to `index.html`.
