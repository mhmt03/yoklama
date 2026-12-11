This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Git Rules

- **Otomatik Git Push:** Herhangi bir hata düzeltmesi, kod değişikliği veya geliştirme tamamlandığında, kullanıcıya sormadan değişiklikleri otomatik olarak `git add .`, `git commit` ve `git push origin main` komutlarıyla Git'e gönder.

---

## Project Map & Architecture (`ogretmenAjanda`)

- **Frontend:** Expo (~57) / React Native (0.86) / React 19 / TypeScript, navigation via `@react-navigation/*` (`App.tsx`, not Expo Router).
- **Backend:** C# ASP.NET Core Web API in `server/OgretmenAjanda.Api` (SQLite `ogretmenajanda.db`).
  - Live URL: `https://ogretmenajanda.runasp.net` | Local API: `http://localhost:5079/api` (see `src/services/apiClient.ts`).
- **Build & Deploy Scripts (root):**
  - `npm run build:web` / `web_ve_server_paketle.bat`: Expo web export + .NET publish packaging.
  - `upload_ftp.ps1`: FTP deploy to `site99031.siteasp.net` (`/wwwroot`).
  - `apk_uret.bat` / `npm run build:apk`: Android APK build (`ogretmenajanda.apk`).

### Key Frontend Screens (`src/screens/`)
- `HomeScreen.tsx` (+ `src/screens/home/`): Teacher cockpit — active/next lesson hero card, daily schedule list (with duty-day red border/label & free-hour substitution duties, 5-min polling), agenda alerts, proctor duties.
- `ScheduleScreen.tsx` & `ScheduleManageScreen.tsx`: Teacher weekly/daily schedule view, AI/Excel schedule import, school sync (`syncScheduleFromSchool`), duty-day banner.
- `SchoolAdminScreen.tsx` (+ `src/screens/schoolAdmin/controllers/`, `tabs/`, `modals/`): School admin panel — teachers, classes, lessons, schedules, duties (`DutyAssignmentTabView.tsx`, `SingleLessonDutyTabView.tsx`), live radar (`RadarTabView.tsx`), snapshot sync (`handleManualSyncSnapshot` / 15-min web auto-sync `handleAutoSyncSnapshot` in `photoAndDataHandlers.ts`).
- `ClassDetailScreen.tsx`, `ClassCockpitScreen.tsx`, `ClassesScreen.tsx`: Class management, attendance, grades, student 360° notes.
- `ExamPlannerScreen.tsx`, `ClassicExamScoringScreen.tsx`, `TeacherOptikResultsScreen.tsx`: Exam planning, proctor duties, classic/optical exam scoring.
- `AgendaScreen.tsx`, `AssignmentsScreen.tsx`, `MessagesScreen.tsx`, `YearlyPlanScreen.tsx`, `ReportsScreen.tsx`, `OperationsScreen.tsx`: Agenda, assignments, messaging, yearly plans, reports, backup/settings.
- `RoleSelectScreen.tsx`, `StudentDashboardScreen.tsx`, `StudentNotesScreen.tsx`, `SuperAdminScreen.tsx`: Role selection, student portal, super admin.

### Key Services (`src/services/`) & Local DB (`src/database/operations/`)
- `apiClient.ts`: Base URL resolution (`getPlatformDefaultApiUrl`), JWT auth, `apiRequest`, session helpers.
- `dutySubstitutionService.ts`: `fetchMySubstitutions`, `fetchMyDutyDays` (with `@my_duty_days_cache`), `fetchSchoolSubstitutions`, `saveSubstitution`, `deleteSubstitution`.
- `schoolSnapshotService.ts`: Offline-first school snapshot (`loadSchoolSnapshotFromStorage`, `patchLocalSchoolSnapshot`, `fetchAndCacheSchoolSnapshot`).
- `scheduleSyncService.ts`: Pulls teacher schedule from server (`syncScheduleFromSchool`).
- `src/database/operations/`: Local SQLite CRUD (`scheduleOperations.ts`, `schoolOperations.ts`, `classOperations.ts`, `studentOperations.ts`, `agendaOperations.ts`, `examPlannerOperations.ts`, `yearlyPlanOperations.ts`, etc.).

### Key Backend Controllers (`server/OgretmenAjanda.Api/Controllers/`)
- `SchoolsController.cs`: School management, snapshot (`{schoolId}/snapshot`), duties (`{schoolId}/duties`, `duties/mine`), substitutions (`{schoolId}/substitutions`, `substitutions/mine`).
- `ExamPlannerController.cs`: Exam planning & `teacher-proctor-duties`.
- `OptikController.cs`, `PermissionsController.cs`: Optical exam processing & role permissions.
