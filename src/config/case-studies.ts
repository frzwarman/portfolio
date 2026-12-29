import type { ProjectCaseStudy } from "./project-types";

/**
 * FORMA'S NUMBERS. Every figure of real use in this entry is here and nowhere else; the card in portfolio.ts repeats some.
 * Counted on 23 December 2026 in the two events' own data. A guest is one phone number, and someone who came to both events
 * counts twice. 13:22 is the time of the vote's first commit.
 */
const FORMA_IN_USE = {
  opening: "404 guests. All found.",
  events: "Check-in and guest management on the web, used at two government events in Indonesia, in November and December 2026.",
  vote: "I committed the vote on 4 November 2026 at 13:22, during the first event, and at 16:10 the hall voted with it on how to seat the room: 108 phones, 54 of them within one minute. Round tables beat classroom tables 55 to 53.",
  result: "At two events, 404 guests checked in some 2,000 times on their own phones, and 342 of them came back for more than one check-in.",
};

// Reading-page content stays out of the client bundle. Claims are grounded
// in the project implementations listed under each study's sources.
export const caseStudies: readonly ProjectCaseStudy[] = [
  {
    slug: "forma",
    opening: FORMA_IN_USE.opening,
    positioning: FORMA_IN_USE.events,
    role: [
      "Sole developer, client to database",
      "Built with AI coding agents"
    ],
    status: "Used at both events; static files on Cloudflare Workers, data in Supabase.",
    overview: `A guest opens a link on their own phone and fills in one form, in Bahasa Indonesia. Everything behind it is one dashboard for the organizers: the live list, sessions, check-out, officials' hotel rooms and flights, prize draws, e-mails, exports and a report to print. I committed the design on 26 October 2026, and the first event opened on 31 October. HADIR, the word the crowd at the top of this page is drawn with, means "present", and who is present is a question well beyond these two events. The name, look and questions are settings, so the same check-in fits a conference, a training course or a school day. It also fits staff attendance, which is where Forma started: as a prototype with clock-in, shifts and leave.`,
    recordings: {
      title: "Front row, backstage",
      lead: "What a guest sees fits on a phone. The organizers get the big screen, the wheel and the report.",
      phone: {
        src: "/media/forma/guest",
        label: "A guest's phone: Nina fills in the form, is thanked by name and votes for round tables. She is invented, like every guest in these recordings."
      },
      screens: [
        {
          src: "/media/forma/draw",
          label: "The prize draw: the database picks the winner, then the wheel turns to the name. The prize is an electric fan."
        },
        {
          src: "/media/forma/report",
          label: "The report, ready to print, with arrivals by day and hour, the vote, the winners, and what guests wrote: good coffee, hard chairs."
        },
        {
          src: "/media/forma/results",
          label: "The big screen: votes on how to seat the room come in, and four bars grow."
        }
      ]
    },
    problem: "Organizers need to know who is in the room, again at every session, from phones they do not control. The app could work and still fail them: two rows for one person, rows missing from the export, phone numbers that lose their first zero in Excel, or a page too heavy for a mid-range Android phone on 4G in a crowded venue.",
    constraints: [
      {
        title: "The guest's own phone, nothing to install",
        description: "Forma is a web page behind a link. Phone, browser and connection are whatever the guest brought."
      },
      {
        title: "No application server",
        description: "The app ships as static files, so Postgres decides what a guest may write and what only an organizer may read."
      },
      {
        title: "A spreadsheet that has to keep up",
        description: "Every check-in and vote is also copied to a Google Sheet. Google runs at most 30 script requests of one account at a time, and a request can fail."
      },
      {
        title: "Sessions that ignore the clock",
        description: "A morning can run past noon, so organizers start each session with a button, not a timer."
      }
    ],
    architecture: [
      {
        title: "From a tap in the hall to the big screen",
        description: "A check-in and a vote take the same road: one request from the phone, one function in Postgres, and every screen and copy reads from there.",
        steps: [
          {
            label: "Static app on Cloudflare Workers",
            detail: "An Expo Router app on React Native Web, exported as static files."
          },
          {
            label: "The session under way",
            detail: "A check-in belongs to the session the organizers started last. They start the next one with a button, and guests check in again."
          },
          {
            label: "One function per action",
            detail: "A check-in calls one function, a vote another. Guests may not write to any table, so both functions check every value again and answer with a status the page can show.",
            branches: [
              {
                label: "Not valid",
                detail: "A phone number that cannot be one, or an answer that is too long. Nothing is stored, and the page says why."
              },
              {
                label: "Already voted, or closed",
                detail: "The phone gets its first picks back, or the page loads the current vote. Nothing is added."
              },
              {
                label: "Recorded",
                detail: "The row is stored. The guest sees a thank-you, and after a vote their picks.",
                continues: true
              }
            ]
          },
          {
            label: "Rows in Postgres",
            detail: "A guest is one row, found by the digits of the phone number, with a count of visits. A ballot is keyed by the vote and a random ID the phone keeps. Row level security is on, and a ballot holds no name."
          },
          {
            label: "The big screen",
            detail: "It asks for the count every 2 seconds, through a function only organizers may call."
          },
          {
            label: "The copy in Google Sheets",
            detail: "After a check-in is saved, pg_net sends it to an Apps Script. Votes wait on a list that a job in Postgres sends every 10 seconds."
          }
        ]
      }
    ],
    hardProblem: {
      title: "Guests come back all day, and nobody is on the list twice",
      problem: "People check in again at every session, for days, and no guest has an account. The same person types 0812 in the morning and +62 812 after lunch, shortens a name or corrects an email. A new row each time would turn one guest into five. Matching too eagerly is worse: until 19 December an email counted as well, so two people who shared an office address became one, under one name.",
      solution: "The phone number is the guest. Postgres reduces it to its digits, turns a leading 62 into 0 and keeps the result unique, so the rule sits in the table and not in the page. The first check-in makes the row. Every later one lands on it as one more visit, with the newest email and answers. The name stays as first given, because anyone can type someone else's number. When organizers start the next session, the page on each phone goes back to the form by itself.",
      steps: [
        "Organizers press the button for the next session. Pressing it twice keeps the first start, so nobody is asked twice.",
        "A phone that checked in before that moment shows the form again.",
        "guestbook_check_in checks every field again and tries to insert a row. The unique phone key decides whether this is someone new.",
        "For a known number it adds a visit to the row, undoes an earlier check-out and answers 'returning'.",
        "The spreadsheet gets a row for every visit, in a tab named after the day and the session.",
        "A test checks one guest in three times, with the number written in different ways, and finds one row with three visits. The same email with another phone makes a second guest."
      ]
    },
    decisions: [
      {
        decision: "Organizers start each session with a button.",
        why: "An earlier version split the day at noon. On 2 November the morning session ran past twelve, and the noon job checked out everyone still inside. I removed the timed jobs that afternoon and undid the check-outs in a migration that keeps a copy of them.",
        tradeoff: "Someone has to press the button; nothing starts on its own."
      },
      {
        decision: "In a vote each phone counts once, and the table decides it.",
        why: `Organizers can also ask the room a question. ${FORMA_IN_USE.vote} It was a show of hands, not an election. A ballot's key is the vote plus a random ID the phone keeps, so a double tap or a retry gets the first picks back.`,
        tradeoff: "The ID lives in the browser's storage, so a private window can vote again. That is fine for chairs, and it rules Forma out for a binding vote."
      },
      {
        decision: "The database draws the winner, and the wheel only shows it.",
        why: "One function takes a lock, picks a random name that has not won and marks it, so two organizers cannot draw the same person. The wheel then turns to that name.",
        tradeoff: "The draw is as fair as the uploaded list and Postgres's random(), which is not a cryptographic generator. Forma keeps the winner, the prize and the time, but no proof of the draw."
      },
      {
        decision: "The Google Sheet is a copy, and it never holds up a guest.",
        why: "A code comment says 'The check-in matters more than its copy in the sheet.' Rows go out in the background, after they are saved.",
        tradeoff: "A send that fails is not retried. A function sends every guest's current row again, but only when someone runs it."
      }
    ],
    failureStates: [
      {
        trigger: "The event's settings cannot be loaded.",
        response: "After one failed attempt the form opens anyway, with its built-in name, look and questions."
      },
      {
        trigger: "The connection drops while a ballot is sent.",
        response: "The page says 'Suara gagal dikirim' (your vote could not be sent) and keeps the picks. Sending again uses the same phone ID, so a vote that did arrive is answered with its first picks and not counted twice."
      },
      {
        trigger: "The organizers close or change the vote while a guest is choosing.",
        response: "The ballot is not counted. The page shows 'Voting sudah ditutup' (voting is closed), or the new options with 'Voting dimulai ulang' (voting has restarted)."
      },
      {
        trigger: "The big screen loses its connection.",
        response: "The last count stays up, and the line under it changes from 'diperbarui langsung' (updated live) to 'koneksi terputus, mencoba lagi…' (connection lost, trying again)."
      }
    ],
    performance: [
      {
        strategy: "A weight limit for the first visit",
        detail: "A script opens the built page in a browser at phone size and fails above 500 KB of gzipped JavaScript, 300 KB of images or 300 KB of video. The README records 447, 268 and 241 KB."
      },
      {
        strategy: "The opening animation loads after the page",
        detail: "A browser downloads one of its files, Chrome the AV1 one."
      }
    ],
    results: [
      FORMA_IN_USE.result,
      "An organizer can change the form, the look and the vote without touching code, and leaves with an Excel file, a Google Sheet and a report to print.",
      "Nothing in the check-in is tied to one kind of event. A conference, a course or an open day needs other questions, not other code. For a team that wants a simple record of who came in and who left, check-in and check-out are already there."
    ],
    limitations: "My database tests run against an embedded Postgres, and none of them puts load on the hosted one; some bugs showed only in production, and have tests now. Without a connection nothing is sent, because there is no offline queue. Forma holds one event at a time, so someone who came to both counts as two guests. Two people who share a phone number share a row, and the database keeps the first and latest visit and a count, not the ones in between. So far it has been used at events only: as staff attendance it would still need shifts, leave and working hours, which stayed behind in the prototype.",
    sources: [
      {
        label: "Check-in function: checks and one row per phone number",
        path: "supabase/migrations/20261223000000_guestbook_checkin_updates_email.sql"
      },
      {
        label: "A repeat matched by phone number alone; before, a shared email merged two people",
        path: "supabase/migrations/20261222000000_guestbook_checkin_phone_only.sql"
      },
      {
        label: "Check-ins to the sheet, after they are saved",
        path: "supabase/migrations/20261103000000_guestbook_sheet_sync.sql"
      },
      {
        label: "Sessions, started by an organizer",
        path: "supabase/migrations/20261109000000_guestbook_sessions.sql"
      },
      {
        label: "Tests of the check-in on an embedded Postgres",
        path: "tests/database/guestbook.test.mjs"
      },
      {
        label: "The noon check-out of 2 November, undone",
        path: "supabase/migrations/20261110000000_guestbook_sesi1_continues.sql"
      },
      {
        label: "The event's settings, and the built-in ones",
        path: "src/services/settings.ts"
      },
      {
        label: "The wheel: the database draws, each name once",
        path: "supabase/migrations/20261116000000_guestbook_wheel.sql"
      },
      {
        label: "The export: every value stays text",
        path: "src/domain/export.ts"
      },
      {
        label: "The weight limit for the first visit",
        path: "scripts/report-weight.cjs"
      },
      {
        label: "The app as static files on Cloudflare Workers",
        path: "wrangler.jsonc"
      },
      {
        label: "The vote, commit 8f8d043 of 4 November, 13:22: one ballot per phone, closing",
        path: "supabase/migrations/20261111000000_guestbook_evote.sql"
      },
      {
        label: "The vote on a guest's phone",
        path: "src/features/EVote.tsx"
      },
      {
        label: "The vote on the big screen",
        path: "src/features/admin/HasilEVote.tsx"
      },
      {
        label: "Votes to the sheet in batches",
        path: "supabase/migrations/20261115000000_guestbook_evote_sheet_batches.sql"
      },
      {
        label: "Vote tests on an embedded Postgres",
        path: "tests/database/evote.test.mjs"
      },
      {
        label: "Where it started: tables for employees, shifts and leave",
        path: "supabase/migrations/20261024000000_workforce_foundation.sql"
      }
    ]
  },
  {
    slug: "takar",
    positioning: "A local-first till, kitchen ticket system and stock ledger for a single cafe or restaurant.",
    role: [
      "Sole developer, client to database",
      "Built with AI coding agents"
    ],
    status: "Working implementation, with a demo mode that keeps its data on the device; built as static files for Cloudflare Workers.",
    overview: "Takar is a Progressive Web App for one cafe or restaurant. It combines the cashier till, kitchen and bar station tickets, and a recipe-level stock ledger. A cashier sells on one tablet, kitchen crew and baristas work from station tablets, and owners and managers run a back office on a laptop. The interface is in Bahasa Indonesia. Takar is built to write work to the device first and queue it for the server second. The hard part is keeping Postgres the authority on money and stock when the tablet was offline.",
    problem: "A cashier has to keep serving when the internet drops, and the server still has to be the authority on money and stock afterwards. The project documents describe Takar as a replacement for a till whose stock is never right and whose deleted sales hide fraud. The documents specify that every sale, batch, delivery, count and waste entry becomes a movement in one append-only stock ledger, and that voids, discounts and refunds need a manager PIN and land in an audit log.",
    constraints: [
      {
        title: "Offline only inside an open shift",
        description: "New work offline needs a shift that is already open, authorized for 12 hours. Opening a shift is refused while the browser reports offline, and void, cash payment and closing the shift still work after the 12 hours."
      },
      {
        title: "One till sells",
        description: "Only the primary till may sell. Paired station tablets and laptops still send their own work, such as ready tickets, waste, batches, counts and catalog changes."
      },
      {
        title: "Tablet clocks can be wrong",
        description: "A device clock can be wrong or stepped. The server accepts an operation stamped no more than 2 minutes ahead and no more than 7 days old."
      },
      {
        title: "Browser storage can disappear",
        description: "Clearing site data destroys unsynced work, and persistent storage can be requested but not guaranteed. The app offers a recovery export of unsent work."
      }
    ],
    architecture: [
      {
        title: "From a tap on the till to the server ledger",
        description: "One path carries every sale, stock and cash operation, from a local write on the tablet to a validated write in Postgres and back.",
        steps: [
          {
            label: "Screens read the device",
            detail: "A Vite and React 19 single-page app with TanStack Router. Screens generally read live from IndexedDB through useLiveQuery, and the till, login screen and app shell load first while the other screens are lazy imports."
          },
          {
            label: "A command checks and stamps",
            detail: "Every write goes through Commands.run, which checks role and device and allows selling only on the primary till. It creates an operation with a UUID, a per-device sequence number and a server-corrected timestamp. Its checks are written to mirror the server's, so that an operation the server would refuse is refused before it is queued."
          },
          {
            label: "Record and outbox commit together",
            detail: "The domain record and its outbox operation are written in one Dexie read-write transaction, so neither exists without the other. Each restaurant, person and device gets its own database, separate for demo and live use."
          },
          {
            label: "Ordered push",
            detail: "Under a Web Lock keyed by restaurant and device, pending operations are sorted by sequence number and sent one RPC at a time, for up to 20 rounds per sync. Older queued operations without a sequence number fall back to timestamp order.",
            branches: [
              {
                label: "Transport failure",
                detail: "The operation stays pending and is retried with exponential back-off and random jitter.",
                continues: true
              },
              {
                label: "Final refusal",
                detail: "The operation is marked rejected and nothing queued after it is sent.",
                continues: false
              }
            ]
          },
          {
            label: "Postgres validates",
            detail: "The apply_operation function is the write path for all 29 operation kinds. It checks actor, role, enrolled device and primary-till ownership, locks the restaurant row, deduplicates by operation id, refuses an order total that does not match its own calculation, and stores the operation with its result."
          },
          {
            label: "Pull and merge",
            detail: "The device pulls from its cursor minus a 10-second overlap and upserts by id, keeping local orders, shifts and counts that still have a pending operation. The same answer carries server time and the device's pairing state. A Supabase Realtime message tells the device when to pull. Polling backs it up while the page is visible: every 5 s on stations, 10 s on the till and 30 s on laptops when that connection is down, and six times slower when it is up."
          },
          {
            label: "Offline shell",
            detail: "Workbox precaches the app shell and falls back to index.html offline, with updates offered by prompt. The build is static files configured for Cloudflare Workers assets with security headers."
          }
        ]
      }
    ],
    hardProblem: {
      title: "A retry must not become a second order",
      problem: "An operation can commit in Postgres while its acknowledgement never reaches the tablet, because the connection drops, the tab is refreshed or a token expires mid-call. The tablet cannot tell that case from one where nothing arrived, so it has to send again. If the server treated the resend as new, a payment, stock deduction or cash movement would be booked twice.",
      solution: "The operation id is created once on the device, committed with the local record, and reused on every resend. The server stores each accepted operation with a canonical copy of its content and its result. A resend with identical content gets the original result back and writes nothing, and the same id with different content is refused. One narrow case remains: a resend re-stamped for a fast device clock can differ from the stored copy and be refused.",
      steps: [
        "Commands.run creates the operation id with crypto.randomUUID before any write, with a fallback for non-HTTPS origins.",
        "In one Dexie transaction it assigns the sequence number and timestamp, runs the domain change and adds the operation to the outbox.",
        "Derived rows reuse the operation id: a preparation's stock movements are named after the operation and the stock item, and a new order's receipt id is MJ- plus the operation id.",
        "synchronize() holds a Web Lock per restaurant and device and sends operations in sequence order, one RPC at a time.",
        "apply_operation locks the restaurant row and compares the canonical content with the stored copy, returning the stored result or refusing with 'Operation ID reused with different payload'.",
        "The device marks the row synced with the server's acknowledgement time, and a dedicated test on each side covers a commit whose acknowledgement was lost."
      ]
    },
    decisions: [
      {
        decision: "Write locally first and queue a transactional outbox.",
        why: "Built so a dropped connection delays sync instead of stopping cash sales in an open shift.",
        tradeoff: "Browser storage can be lost, and sync, clock skew and per-identity databases become the app's own responsibility."
      },
      {
        decision: "One validated RPC for every sale, stock and cash operation, with clients holding SELECT only under row level security.",
        why: "The server stays the authority on money and stock even when a command was made offline, so a hidden button is never the only guard.",
        tradeoff: "Every business rule exists twice, in TypeScript and in PL/pgSQL. The function has been re-created in 10 migrations and patched in place once more."
      },
      {
        decision: "Halt the queue on the first rejected operation.",
        why: "Later operations may depend on the refused one, such as a payment on an order the server never accepted. The code comment reads 'Never skip a rejected dependency or reorder later operations'.",
        tradeoff: "One refused operation stops everything behind it until it is discarded, and the server's time-freshness rules had to be relaxed to stop the outbox halting."
      },
      {
        decision: "Order the queue by a per-device sequence number and stamp it with server-corrected time.",
        why: "The sequence number is assigned inside the same transaction as the write, so a clock change cannot reorder the queue.",
        tradeoff: "Extra state to keep and special cases: operations stamped too far ahead of the server clock are re-stamped before sending, older queued operations without a sequence number fall back to timestamp order, and a banner asks the cashier to fix the clock when the offset passes 60 s."
      },
      {
        decision: "Ask before updating the app on the working screens.",
        why: "An automatic reload could land while a cashier is halfway through taking payment.",
        tradeoff: "A till can keep running an old build until someone taps 'Perbarui sekarang' (update now)."
      }
    ],
    failureStates: [
      {
        trigger: "The network drops while selling.",
        response: "The action is already saved on the device and its operation stays pending, retried with exponential back-off and random jitter. The shell shows 'Offline', or how many operations wait, as in '3 belum tersinkron' (3 not synced yet), and actions that need the server answer 'Tindakan ini perlu koneksi server' (this action needs a server connection)."
      },
      {
        trigger: "The server applies an operation but the acknowledgement is lost.",
        response: "The operation is still pending on the device and is sent again with the same id. The server returns the stored result without writing again, and the device marks it synced."
      },
      {
        trigger: "The server refuses an operation for good.",
        response: "The operation is marked rejected and nothing after it is sent. Discarding it also drops the later operations that depend on it and rewinds the pull cursor so the server's copy of the affected orders and shifts returns."
      },
      {
        trigger: "The till is unpaired or replaced by another device.",
        response: "The next pull reports it and selling stops at once with an explanation, while the unsent queue is kept on the device."
      },
      {
        trigger: "A receipt or ticket is sent to print.",
        response: "The print is recorded as 'requested' and the app says 'Cetak diminta, belum berarti kertas tercetak' (print requested, which does not mean paper came out). The operator confirms with 'Saya sudah melihat hasil cetak' (I have seen the printout)."
      }
    ],
    performance: [
      {
        strategy: "Order entry is built to never wait on the network",
        detail: "Screens subscribe to IndexedDB and commands write locally, while sync runs in the background on a Realtime message, on a timer, on the online event and when the tab becomes visible. No latency figure is recorded in the repository."
      },
      {
        strategy: "Route-level code splitting with a bundle budget",
        detail: "The till, the login screen and the app shell are in the initial bundle, and the other screens are lazy imports. A measure script, run by hand, checks the gzipped initial JavaScript against a 300 KiB budget. The latest build is over it, at 318 KiB."
      },
      {
        strategy: "Precached shell and long-lived asset caching",
        detail: "Workbox precaches scripts, styles, HTML, SVG and fonts, and fingerprinted assets are served immutable for a year. The variable font is self-hosted, so no font request leaves the origin."
      },
      {
        strategy: "Bounded memory on a long-running till",
        detail: "The app keeps only the newest 500 orders in memory and updates stock balances as movements are written. The recovery export is serialized in chunks, because one large string of a till's history throws a RangeError."
      }
    ],
    results: [
      "Takar is built so that a cash order can be taken and paid inside an open shift with no connection, kept on the device, and sent to Postgres in the order the device made it once the network returns.",
      "It renders kitchen and bar tickets that mark reprints and new lines, and it records stock from recipes as movements in one append-only ledger."
    ],
    limitations: "I have not yet tested Takar against the hosted database under load. Printing is unconfirmed on hardware, including an ESC/POS path through the RawBT app. Clearing site data destroys unsynced work, so I built a recovery export for it. Recipe stock is an estimate until a physical count, and a refund never restores stock.",
    sources: [
      {
        label: "Commands and the local outbox transaction",
        path: "src/lib/commands.ts"
      },
      {
        label: "Ordered push, back-off and pull",
        path: "src/lib/sync.ts"
      },
      {
        label: "apply_operation, idempotency check and validations (patched later by the partial refund migration)",
        path: "supabase/migrations/202611250001_qa_fixes.sql"
      },
      {
        label: "Receipt and kitchen ticket",
        path: "src/features/orders/Receipt.tsx"
      },
      {
        label: "Architecture and known limits",
        path: "README.md"
      }
    ]
  },
  {
    slug: "arus",
    positioning: "A shared household money ledger where Postgres enforces access and ledger validity.",
    role: [
      "Sole developer",
      "Database schema and policies",
      "Front-end engineering"
    ],
    status: "Implements sign-in, shared workspaces, ledger, budgets, reports and exports. The live site is a sample household in the browser, with no sign-in and no database.",
    overview: "Arus is a phone-first web app for a household or a small group of invited people who want one shared record of their money. It records income, expenses and transfers in whole rupiah across cash, bank and e-wallet accounts, with monthly budgets and reports. There is no application server. The browser talks to Postgres through Supabase with a publishable key, so the database itself has to decide who may read or change a row and what a valid row is. That is the hard part.",
    recordings: {
      title: "In the hand, on the desk",
      lead: "A phone at the shop, a bigger screen at the end of the month. The household is made up.",
      phone: {
        src: "/media/arus/phone",
        label: "On a phone: the months flow past, then the sample household opens on its balance and the month's river of spending."
      },
      screens: [
        {
          src: "/media/arus/ledger",
          label: "On a desk: from the home page to the list of transactions, with who added each one."
        }
      ]
    },
    problem: "A household's money sits in several places: cash, a bank account, an e-wallet. Members need one record they can trust, without a bank integration and without paying for a server. Arus is built for a narrow job: record what it is told and add it up correctly. The browser holds only a publishable key, so the rules on who sees a household's money and what counts as a valid entry have to hold against a request written by hand.",
    constraints: [
      {
        title: "No application server",
        description: "The app ships as static files, and the browser holds a publishable key anyone can read from the bundle. Authorization and ledger validity have to live in Postgres."
      },
      {
        title: "Whole rupiah, Jakarta time",
        description: "Amounts are whole Indonesian rupiah and dates resolve in Asia/Jakarta. The input parser rejects any non-zero fraction of a rupiah."
      },
      {
        title: "No paid plan needed",
        description: "Nothing in the setup needs a paid plan. The free Supabase plan pauses a project after a week without activity and keeps no automatic backups."
      },
      {
        title: "Several people, different rights",
        description: "A shared workspace has owners, editors and viewers. Members read, owners and editors write, and viewers stay read-only."
      }
    ],
    architecture: [
      {
        title: "From a static page to a row in Postgres",
        description: "Each request leaves a static single-page app and is judged by the database, which enforces access and ledger validity.",
        steps: [
          {
            label: "Static app on Cloudflare Workers Static Assets",
            detail: "Vite builds a React 19 and TypeScript single-page app into static files. Wrangler serves them with no Worker script and rewrites deep links to index.html."
          },
          {
            label: "Session and access gate",
            detail: "supabase-js is created with the publishable key only and signs in with Google using PKCE. The app calls bootstrap_me(), and a gate decides which screen to render; the code comment says the real enforcement is row level security.",
            branches: [
              {
                label: "Signed out",
                detail: "In a build with a database, the first page offers Google sign-in and the sample household."
              },
              {
                label: "Email not verified",
                detail: "bootstrap_me() reports the person as not approved and creates no workspace. The gate shows \"Verify your email address\"."
              },
              {
                label: "No database in the build",
                detail: "Nobody can sign in, and the first page offers only the sample household. There supabase-js is given a stand-in in the browser instead of a server: the screens run their real queries against made-up data, and a reload starts over. The live site is this build."
              },
              {
                label: "Approved",
                detail: "The app shell renders the person's workspace.",
                continues: true
              }
            ]
          },
          {
            label: "Routing and a scoped cache",
            detail: "TanStack Router defines eight gated routes plus an invitation route. TanStack Query keys start with the user id or the workspace id, so one workspace's data is never served from another's cache."
          },
          {
            label: "Data access through PostgREST",
            detail: "Feature modules read and write tables directly and call database functions for anything aggregated or privileged. An update carries the updated_at value the form loaded with."
          },
          {
            label: "Authorization in Postgres",
            detail: "Row level security is on for every table, with policies keyed on workspace membership, column-level grants, and SECURITY DEFINER role helpers with an empty search_path."
          },
          {
            label: "Ledger model and integrity",
            detail: "Amounts are bigint in a bounded domain, a transfer is one row holding both accounts, and composite foreign keys include the workspace id. Balances come from a view, and triggers protect ownership columns and write an append-only audit log of changes to accounts, transactions and budgets."
          },
          {
            label: "Tests against the real migrations",
            detail: "The database tests boot PGlite, an in-process Postgres, apply a small shim for Supabase's auth schema and run every migration file in order. Assertions run as the authenticated role with the same request.jwt.claims setting PostgREST uses."
          }
        ]
      }
    ],
    hardProblem: {
      title: "A finance app with no server, where the database is the trusted party",
      problem: "The app ships as static files, and the browser holds a key anyone can read from the bundle. The rules on who may see a household's money, who may change it and what a valid transaction is must therefore hold against a hand-written request that never touches the interface. Rules written as SQL policies are easy to get subtly wrong, and a UI test cannot see them.",
      solution: "Authorization and ledger validity are written as Postgres objects: row policies, column grants, constraints, triggers and a few privileged functions. They are tested by running the real migration files in PGlite and issuing statements as the same database role with the same request.jwt.claims setting PostgREST uses, with a small hand-written shim standing in for Supabase's auth schema. The claims are a minimal hand-built object, and the hosted project's default privileges are not reproduced. The repository also records one hole and fixes it in its own migration, with a test added alongside.",
      steps: [
        "Deny by default. Privileges are revoked from the anon and authenticated roles and granted back explicitly, and row level security is on for all twelve tables. The two quick-add tables added later get explicit grants without a revoke of their own.",
        "Answer the role question in one place. app.role_in() reads the caller's membership, and is_member, can_write and is_owner build on it. They run as SECURITY DEFINER with an empty search_path, so policies on workspace_members can call them without recursing.",
        "Use one policy shape for the financial tables: members select, owners and editors insert, update and delete, and inserts must carry created_by = auth.uid(). Columns are narrowed as well: invitation token hashes are withheld and the audit table is select-only.",
        "Make invalid rows unrepresentable. Composite foreign keys include workspace_id, a category's kind must match the transaction type, a CHECK constraint defines the shape of a transfer, and triggers refuse rewriting ownership columns or removing the last owner.",
        "Keep privileged work in a few functions. create_invitation stores only a SHA-256 hash of the token, accept_invitation checks revoked, used, expired and email match in one transaction, and aggregates run as SECURITY INVOKER so row policies apply as written.",
        "The recorded hole: role_in() returned null for a non-member, so guards written as \"if not app.is_owner(...)\" never fired for an outsider, and a signed-in user could invite themselves as owner of a shared workspace whose id they knew. The fix wraps the helpers in coalesce(..., false), and a regression test was committed with it."
      ]
    },
    decisions: [
      {
        decision: "No application server. The browser talks to Postgres through Supabase's REST layer with the publishable key only.",
        why: "It is the founding choice in the README, and nothing in the setup needs a paid plan.",
        tradeoff: "Every rule has to be written in SQL, and every feature costs a migration, its policies and its authorization tests as well as a screen. The app also depends on a free project that pauses after a week without activity."
      },
      {
        decision: "Balances are derived by a view and never stored.",
        why: "With no balance column, there is nothing to drift. The view sums opening balance, income, expenses and transfers in and out on every read.",
        tradeoff: "Each read recomputes the balance from all of an account's transactions, and the product has no per-row running balance."
      },
      {
        decision: "A transfer is one row holding both account ids.",
        why: "It is atomic by construction, so it cannot be half-recorded or counted as income or spending.",
        tradeoff: "Any query that asks which rows touch an account has to check both columns."
      },
      {
        decision: "Money is whole rupiah stored as bigint in a domain bounded to plus or minus 10^15.",
        why: "To keep fractional money arithmetic out of the ledger. Sums and balances come back as text and are parsed by toMoney(), which throws rather than rounds.",
        tradeoff: "There are no cents and no second currency. Row amounts still arrive as ordinary JSON numbers, and a sum beyond JavaScript's safe-integer range makes toMoney() throw."
      },
      {
        decision: "No realtime subscriptions or polling. Reads are cached for 30 seconds and the visible screen re-reads when the app returns to the foreground.",
        why: "To stay inside the free-tier request and egress budget while still showing a quick add made from the phone.",
        tradeoff: "A change made by another member is not pushed. It appears on the next focus or after the stale window."
      }
    ],
    failureStates: [
      {
        trigger: "Two people edit the same transaction, and the second save carries an out-of-date updated_at.",
        response: "The update matches zero rows and the app shows \"This transaction was changed or removed by someone else. Reload and try again.\" The app's edit is not saved over the newer one. The check lives in the app's own update requests, so a request without it would overwrite, and deletes carry no such check."
      },
      {
        trigger: "A double tap or a retry submits the same transaction twice.",
        response: "The pair of workspace id and client request id is unique in the database, and the form reuses its request id until a save succeeds, so the retry lands on one row. The quick-add endpoint replies \"Already saved\"."
      },
      {
        trigger: "A member is removed from a workspace while still signed in.",
        response: "Row policies stop returning rows, and aggregate functions raise \"You do not have access to this workspace\" instead of a zero that looks like an empty workspace. Permission errors are not retried, and the app falls back to the first workspace the person still belongs to."
      },
      {
        trigger: "An invitation link that is unknown, revoked, already used, expired, or opened by a different email address.",
        response: "accept_invitation() raises a specific message for each case, such as \"This invitation was issued to a different email address\", and adds no membership. It locks the invitation row while it checks."
      },
      {
        trigger: "A sign-in whose email is not marked verified.",
        response: "bootstrap_me() reports the person as not approved and creates no workspace, and the gate shows \"Verify your email address\"."
      }
    ],
    performance: [
      {
        strategy: "Aggregate in the database, page the list",
        detail: "Totals, spending by category, the monthly series and budget progress are computed by Postgres functions over the whole filtered set. The list loads 25 rows at a time with an exact count, and exports read in chunks of 1000 so nothing is cut off."
      },
      {
        strategy: "A short-lived cache instead of live subscriptions",
        detail: "Queries go stale after 30 seconds, are kept for 5 minutes and re-run when the window regains focus. A previous month's result stays on screen only if it came from the same workspace, and in-flight requests are canceled on a workspace switch."
      },
      {
        strategy: "Indexes shaped to the ledger",
        detail: "transactions_ledger_idx on workspace_id, occurred_on descending and created_at descending matches the default list order. Partial indexes cover transfer and category lookups and unarchived accounts. No query plan is recorded."
      },
      {
        strategy: "Small first-paint details",
        detail: "An inline script applies the dark class and theme color before first paint, and font hosts are preconnected. Route changes use a 0.16 second fade that is skipped under reduced motion. The repository records no measured load or runtime numbers."
      }
    ],
    results: [
      "Arus records income, expenses and transfers across cash, bank and e-wallet accounts, with monthly budgets that copy forward, reports, and CSV or .xlsx export written in the browser.",
      "Anyone can look around a sample household as its owner, editor or viewer, without an account.",
      "A household can share a workspace through single-use, expiring invitations with owner, editor and viewer roles, and a quick-add endpoint parses the text of a bank receipt sent from an iPhone Shortcut."
    ],
    limitations: "The hosted database is switched off on purpose, so the live site shows the sample only. The sample imitates the role rules in JavaScript; the Postgres policies are exercised by the database tests, not by the live site. I have not verified Google sign-in on a hosted build, and not every layout has been inspected in a browser. Receipt parsing is tuned for BCA-style receipts. I have no usage or performance numbers yet.",
    sources: [
      {
        label: "Security migration: revokes, row policies, column grants",
        path: "supabase/migrations/20250101000100_security.sql"
      },
      {
        label: "Schema: money domain, transfers, balance view",
        path: "supabase/migrations/20250101000000_schema.sql"
      },
      {
        label: "Null-safe role check fix",
        path: "supabase/migrations/20250101000450_null_safe_role_checks.sql"
      },
      {
        label: "Database test harness on PGlite",
        path: "tests/db/harness.ts"
      },
      {
        label: "Client cache rules",
        path: "src/app/query.ts"
      },
      {
        label: "The sample household's stand-in backend",
        path: "src/demo/backend.ts"
      }
    ]
  },
  {
    slug: "siteos",
    positioning: "A site builder where owners edit typed sections in a preview built from the public site's components.",
    role: [
      "Sole developer",
      "Built with AI coding agents"
    ],
    status: "The live site is a demo without accounts: the Studio and the renderer run, and the hosted database is off on purpose. The full setup is three Cloudflare Workers and Supabase, and all nine roadmap milestones are marked done.",
    overview: "SiteOS is a headless CMS and visual site builder for the owners and marketing staff of small and medium businesses. Owners build pages from 24 typed section types, such as Hero, Menu and Opening hours, and edit copy, layout variant and theme in a three-panel Studio with a live preview. Sixteen business packs, from cafe to law firm, propose a starting site. The hard part is keeping the preview true to the public page, and keeping a draft apart from the version visitors see until the owner publishes.",
    recordings: {
      title: "Pick it, then change it",
      lead: "Pick a business, then change its words. No account, and nothing leaves the visitor's browser but the page being drawn.",
      phone: {
        src: "/media/siteos/phone",
        label: "On a phone: a cafe, a barbershop, a photographer and a hotel, then the hotel's heading is rewritten in the Studio."
      },
      screens: [
        {
          src: "/media/siteos/studio",
          label: "In the Studio: the hotel's heading becomes 'Sleep above the clouds', and the page beside it follows."
        }
      ]
    },
    problem: "A small business needs a professional website it can edit itself, without touching CSS or breaking the layout. The preview should match the page visitors get as closely as it can. SiteOS stores each page as typed JSON sections with a schema version, never as HTML, and renders drafts and published pages through the same Astro components. A mutable draft sits apart from numbered published versions, so visitors keep seeing the live version until the owner publishes.",
    constraints: [
      {
        title: "No CSS for owners",
        description: "Owners choose among predefined layout variants, alignment, theme and copy. There is no freeform layout and no custom-CSS field."
      },
      {
        title: "Two apps, two origins",
        description: "The Studio is a React single-page app, and the public site is Astro rendered on a Cloudflare Worker at a different origin. The preview has to cross that boundary on every edit."
      },
      {
        title: "Five roles per site",
        description: "Each site has owner, admin, publisher, editor and viewer roles, and all 16 tables have row-level security enabled. Only a publisher or above can publish."
      },
      {
        title: "Free-tier image handling",
        description: "Image handling was planned around a free tier with no Images binding or per-request transforms. No storage credential may reach the browser."
      }
    ],
    architecture: [
      {
        title: "From an edit to a published page",
        description: "How one change travels from the Studio to a visitor.",
        steps: [
          {
            label: "Section registry",
            detail: "Each section type is one defineSection() call holding its Zod schema, defaults, layout variants, inspector fields and migrations. The registry of 24 types drives the picker, the generated inspector and validation."
          },
          {
            label: "Editor state",
            detail: "A framework-free reducer holds the page, the selection and undo history, and edits to one field within 800 ms merge into one undo step. The Studio autosaves 1 s after the last edit, one save at a time."
          },
          {
            label: "Live preview",
            detail: "The Studio sends the resolved draft to the renderer's preview shell in an iframe, over an origin-checked, schema-validated postMessage channel. The shell posts it to a render route that uses the same Astro section components as the public routes, then swaps the returned HTML into place."
          },
          {
            label: "Draft save",
            detail: "Drafts go to Supabase Postgres through one function that locks the row and compares revisions. A stale save is rejected with a revision conflict."
          },
          {
            label: "Publish",
            detail: "The Publish dialog normalizes the page with the registry, lists changes against the live version, and inlines global sections, library entries and form definitions.",
            branches: [
              {
                label: "Valid",
                detail: "The publish function writes the next numbered version, moves the published pointer and records an audit log entry.",
                continues: true
              },
              {
                label: "Blocked",
                detail: "Invalid sections, unsaved edits or a revision conflict stop the publish."
              }
            ]
          },
          {
            label: "Public rendering",
            detail: "Astro runs in server output on a Cloudflare Worker and reads published pages through two functions that join through the published pointer, so a draft cannot be returned. Redirects, form definitions and form submissions use separate functions."
          },
          {
            label: "Edge worker",
            detail: "A Hono worker on Cloudflare handles ticketed image uploads into R2, asset serving, the public form endpoint and a publisher-only cache purge hook."
          }
        ]
      }
    ],
    hardProblem: {
      title: "A preview built from the public site's components",
      problem: "The Studio is a React single-page app. The public site is Astro, rendered on a Cloudflare Worker at another origin. A second preview written in React would drift from what visitors see. So every edit has to reach the real Astro components across origins, keep up with typing, refuse untrusted messages, and still let a click in the preview select the right field.",
      solution: "The Studio embeds the renderer's own preview shell in an iframe. Both sides check the exact origin of every message and validate it with shared Zod schemas. The shell posts the draft to a render route on its own origin, which renders it with Site.astro and PageRenderer.astro, and swaps the returned main element into place. The preview still differs in small ways. It uses the draft theme, a fixed site name, noindex headers, and a dark notice in place of an invalid section, which the public route skips.",
      steps: [
        "The iframe loads the preview shell and announces that it is ready to the Studio origin that opened it, one of a configured list.",
        "The Studio ignores any message from another origin, from another window, or that fails its schema.",
        "Content and theme changes send a render after a 120 ms debounce, and selection changes only move the outline, with no re-render.",
        "The render route accepts only POST, validates the payload again and renders the page with the same Astro section components as the public site.",
        "The shell parses the returned HTML with DOMParser, adds missing stylesheets and replaces its content, and a sequence counter drops responses that a newer render has superseded.",
        "A click in the preview finds the nearest section and field and brings up that field in the Studio inspector, focused unless the device is a touch screen."
      ]
    },
    decisions: [
      {
        decision: "One renderer for preview and public site. The preview fetches HTML from the same PageRenderer.astro the public routes use.",
        why: "The docs state there is no second preview implementation, so section markup lives in one place.",
        tradeoff: "Every edit costs a round trip to the renderer, the preview depends on the renderer being reachable, and both origins must match exactly. The cross-origin protocol, stylesheet syncing and race handling are extra code."
      },
      {
        decision: "Pages are typed JSON sections with a schema version, and one defineSection() call defines schema, defaults, variants, inspector and migrations.",
        why: "Validation, the generated inspector and stepwise migrations come from one definition. Unknown or invalid sections can be kept and flagged, so nothing is dropped.",
        tradeoff: "Owners cannot place things freely or write CSS, and pick among 67 variants across 24 types. A new section type needs a definition, an Astro renderer and a map entry, which a test keeps in sync."
      },
      {
        decision: "Stale saves are rejected. Drafts carry an integer revision, and the save function raises a revision conflict when the expected revision is behind.",
        why: "A code comment reads \"Never last-write-wins.\" The migration comment and commit message say the error code moved from SQLSTATE 40001 to P0001 because 40001 is retried by PostgREST and connection poolers, which turned a conflict into a hang.",
        tradeoff: "There is no real-time collaboration and no merge. A second editor of the same page sees \"Changed elsewhere\" and must reload, losing unsaved local edits."
      },
      {
        decision: "Published versions are immutable and self-contained. Global sections, library entries and form definitions are inlined at publish, and a database trigger blocks updates to version rows.",
        why: "A public page needs one function call and no further lookups, and later edits to shared content cannot change an old version.",
        tradeoff: "A changed global section or library entry reaches live pages only when each page is republished. The Studio does the resolving, and the server checks only page id, slug and basic structure. Each publish also snapshots the site-wide theme and settings."
      },
      {
        decision: "Images are resized in the browser and uploaded through a ticketed edge worker.",
        why: "The free tier has no Images binding or per-request transforms, no storage credential should reach the browser, and published pages carry their own srcset sources.",
        tradeoff: "It depends on createImageBitmap and OffscreenCanvas in the editor's browser. Each image takes up to four uploads, GIFs and PDFs are stored as they are, and SVG is refused for lack of a sanitizer."
      }
    ],
    failureStates: [
      {
        trigger: "Another session saved the same page first.",
        response: "The save function raises a revision conflict and leaves the stored draft unchanged. Autosave stops, the top bar shows \"Changed elsewhere\" with a Reload action, and Publish is blocked."
      },
      {
        trigger: "The preview renderer is unreachable, or a render fails.",
        response: "After 8 s without a ready signal, the Studio shows a message with a Retry button. A failed render shows the error inline with \"Your draft is still safe.\""
      },
      {
        trigger: "A section has an unknown type, a newer schema version, a missing migration step or invalid props.",
        response: "The section is kept and flagged. The preview shows a notice in its place, public pages skip it, and the Publish dialog refuses to publish."
      },
      {
        trigger: "Uploaded bytes do not match the declared type, or the upload ticket is invalid or expired.",
        response: "The edge worker answers 415 for a type mismatch and 403 for a bad or expired ticket. If metadata registration fails after the bytes are stored, the worker deletes the variants it stored."
      },
      {
        trigger: "A form submission looks automated, is too large or fails validation.",
        response: "A best-effort rate limit, held in memory per worker isolate, answers 429, and bodies over 64 KB get 413. A filled honeypot or a form open for under 3 s or over 24 h gets 422, and a database function then validates the fields."
      }
    ],
    performance: [
      {
        strategy: "Short shared-cache lifetime for published pages",
        detail: "Public HTML and the JSON content API are sent with s-maxage=60, stale-while-revalidate=86400 and an ETag equal to the version id, and the JSON API answers 304 on a match. The 60-second lifetime is designed so a publish reaches visitors in about a minute, and a purge hook can make it immediate when Cloudflare zone credentials are set. Stale-while-revalidate can serve the old version longer. None of this is measured."
      },
      {
        strategy: "Responsive images prepared at upload",
        detail: "The URLs of WebP variants at 1920, 960 and 320 px are stored in the section, so the page emits srcset with explicit width and height and no database lookup. Only the media of the first section below the navigation loads eagerly."
      },
      {
        strategy: "Almost no client JavaScript",
        detail: "Among the 24 section renderers, only the form section includes a script, a progressive enhancement over a form that posts without it. A page links at most two self-hosted font stylesheets."
      },
      {
        strategy: "An editor that renders through a server",
        detail: "Preview renders wait 120 ms after the last change, selection never re-renders, and superseded responses are dropped. Image resizing runs in a Web Worker, built so the interface thread stays free."
      }
    ],
    results: [
      "An owner can compose a page from typed sections, check it in a preview built from the same Astro components as the public site, and publish a numbered version that a server-rendered Astro site serves with shared-cache headers.",
      "Without an account, a visitor picks one of 16 businesses and seven styles, edits the finished site in the real Studio and publishes it. A stand-in backend keeps it all in their own browser, so nobody else can open it.",
      "The Studio can also start a multi-page site from a business pack, switch among seven theme presets without changing content, upload images and collect form submissions."
    ],
    limitations: "The live demo does not exercise sign-in, roles, row-level security, uploads to R2 or the public routes. I have checked image uploads only against a local R2 simulation, and the database and end-to-end tests skip without secrets. There is no real-time collaboration and no custom domains yet, and the interface is English only.",
    sources: [
      {
        label: "Shared page renderer",
        path: "apps/renderer/src/components/PageRenderer.astro"
      },
      {
        label: "Preview bridge in the Studio",
        path: "apps/studio/src/editor/Preview.tsx"
      },
      {
        label: "Section definition",
        path: "packages/sections/src/registry/define.ts"
      },
      {
        label: "Publishing and immutable versions",
        path: "supabase/migrations/20260922090000_publishing.sql"
      },
      {
        label: "Edge worker for uploads and forms",
        path: "apps/edge/src/index.ts"
      },
      {
        label: "The demo's backend in the browser",
        path: "apps/studio/src/demo/backend.ts"
      }
    ]
  },
  {
    slug: "pixy",
    positioning: "A non-destructive photo editor that runs in the browser and keeps photos on the device.",
    role: [
      "Sole developer",
      "Built with AI coding agents"
    ],
    status: "Runs in the browser; import, eight editing tools including 39 looks, undo, autosave and export are implemented, with a Cloudflare Worker deploy configured.",
    overview: "Pixy is a photo editor that runs in a browser tab. It imports JPEG, PNG, WebP and, where the browser decodes it, AVIF files. It edits them on the GPU through WebGL2 and exports the result without sending the photo to a server. Its stated audience is people who want to edit personal photos without an account or upload, on ordinary Android phones first and desktop second. The hard part is doing a server's work in a phone browser, including exporting images larger than one GPU render target.",
    recordings: {
      title: "One photo, every look",
      lead: "The first page is the engine at work: one photo, every look, before anything is opened.",
      phone: {
        src: "/media/pixy/phone",
        label: "On a phone: the photo in tiles, then the Neon and Golden Hour looks with a line to pull across them."
      },
      screens: [
        {
          src: "/media/pixy/line",
          label: "The Teal Night look: the line is pulled aside, and the original comes back under it."
        }
      ]
    },
    problem: "The goal is strong editing and film looks without sending private photos to a server. Decoding, rendering, export and storage all happen in a browser tab, and the README names ordinary Android phones as the first target. Large files must be decoded within a size cap and fail with a clear message when memory runs out. Slider drags must stay interactive on a limited GPU. Exports can be larger than one GPU render target. Projects must persist with no backend.",
    constraints: [
      {
        title: "Photos stay on the device",
        description: "There is no image backend. An end-to-end test asserts that no external request is made during import, edit and export."
      },
      {
        title: "Phone memory and GPU limits",
        description: "The editor works on a preview capped at 2200 px, smaller on devices reporting 4 GB of memory or less, and never above the GPU texture limit. Source files above 120 megapixels are refused."
      },
      {
        title: "WebGL2 is required",
        description: "Rendering runs on WebGL2 through PixiJS: a geometry pass built from Pixi sprites, then color, detail, glow and finish passes, each with its own GLSL program. Without WebGL2 the app can only display the photo, because there is no CPU fallback renderer."
      },
      {
        title: "Browser storage only",
        description: "Projects live in the browser's own storage, which the browser can evict or clear. There is no account, sync or backup."
      }
    ],
    architecture: [
      {
        title: "From file to finished image",
        description: "One path carries a photo from import to export, and the same GPU pipeline draws the preview, the look thumbnails and the exported file.",
        steps: [
          {
            label: "Import and decode",
            detail: "The first 16 bytes of the file are checked for its real type, and GIF and HEIC are rejected. A worker decodes it with createImageBitmap, honoring EXIF orientation, and resizes it to the planned preview size; without workers it decodes inline."
          },
          {
            label: "Store on the device",
            detail: "The original file is written once to the Origin Private File System, or to IndexedDB where that is unavailable. Project details and edit settings go to IndexedDB, autosaved after an 800 ms pause and flushed when the page is hidden."
          },
          {
            label: "Hold the edit",
            detail: "All edits live in one EditState object in a small external store. Undo keeps up to 100 snapshots of that object, and one slider drag counts as one step."
          },
          {
            label: "Render the preview",
            detail: "The canvas host subscribes to the store outside React's render cycle, and the renderer batches changes into one animation frame. A geometry pass built from Pixi sprites feeds color, detail, glow and finish passes written in GLSL, and detail and finish are skipped when unused."
          },
          {
            label: "Apply a look",
            detail: "A look is blended onto the user's own settings as base plus preset times intensity, with curves interpolated toward the preset curve. Look thumbnails are drawn by the same renderer from a 320 px copy of the preview."
          },
          {
            label: "Track the histogram",
            detail: "After each frame the preview is read back at 256 px and binned into red, green, blue and luma histograms in a worker, at most once every 120 ms."
          },
          {
            label: "Export",
            detail: "The original is decoded again at full resolution and rendered through the same pipeline. The result is encoded to JPEG, PNG or WebP where the browser supports it and saved by download or the Web Share API.",
            branches: [
              {
                label: "Single pass",
                detail: "Used when the output's longest edge is within both the GPU texture limit and 4096 px and the source fits one texture.",
                continues: true
              },
              {
                label: "Tiled",
                detail: "Used for larger outputs: overlapping tiles are rendered, trimmed and joined on a 2D canvas.",
                continues: true
              }
            ]
          }
        ]
      }
    ],
    hardProblem: {
      title: "Exporting past the size of one GPU render target",
      problem: "The editor previews at most 2200 px, but export renders the original, and the end-to-end test uses a 6000 × 4000 image. Some shaders read neighboring pixels, bloom and halation blur across the frame, and vignette and grain depend on position in the frame. A phone GPU may not be able to hold one render target that large; a code comment notes that a full 8192 × 8192 RGBA target is 256 MB. Plain tiles would leave seams at tile edges, a different glow in each tile, and vignette and grain restarting in every tile.",
      solution: "One pipeline function serves preview, thumbnails and export, and is told which part of the full frame each render covers. Export renders tiles with an overlap margin sized from the widest detail kernel, trims the margin and joins the tiles on a 2D canvas. Glow is rendered once for the whole frame from the preview image and shared by every tile. Vignette and grain read full-frame coordinates and blur and grain radii scale with the shorter side, so those effects are designed to match the preview.",
      steps: [
        "Choose the path: render in one pass if the output's longest edge is within the GPU texture limit and 4096 px and the source fits one texture, otherwise tile.",
        "Render bloom and halation once for the whole frame, at low resolution from the preview image, so every tile samples the same glow.",
        "Size the overlap from the widest detail kernel and keep each padded tile at or under 2048 px. By the code's arithmetic, a 6000 × 4000 export with detail on becomes a 4 × 3 grid of 12 tiles.",
        "For each tile, invert the crop, rotation, straighten and flip transform to find the part of the source it needs, and crop the decoded original to that region.",
        "Render the padded tile, clamp padding at the image border so edge tiles match a single-pass render, then trim the margin.",
        "Draw the tile onto the output canvas, release its bitmap, yield to the browser and report 'Rendering tile i of n' before the next one."
      ]
    },
    decisions: [
      {
        decision: "Fixed GLSL passes for color, detail, glow and finish, after a Pixi geometry pass, instead of one Pixi filter per slider.",
        why: "All tonal and color math fits in one fragment shader, while detail, glow and finish each need their own pass. An explicit pipeline lets preview, thumbnails and export share one code path, and passes with nothing to do are skipped.",
        tradeoff: "The color shader is a single 122-line program carrying every tonal control, which is less modular than per-effect filters, and Pixi's own filter system goes unused."
      },
      {
        decision: "Store the original bytes once plus a small EditState record instead of an edited copy of the photo.",
        why: "Edits stay non-destructive and cheap to save. A migration step fills missing values from defaults, so new shader settings are not meant to break old projects.",
        tradeoff: "Every project open decodes and renders the original again, export decodes the full file again, and undo history is lost on reload."
      },
      {
        decision: "A 37-line store built on useSyncExternalStore instead of a state library.",
        why: "Slider drags update the store and the canvas host passes changes to the renderer outside React, so the canvas component does not re-render during a drag.",
        tradeoff: "There is no middleware, persistence helper or devtools, and listeners receive every change and must compare it themselves. A code comment names Zustand as the swap if those are needed."
      },
      {
        decision: "Run export on the main thread with the live preview renderer, yielding between tiles.",
        why: "It reuses the compiled shaders and the single pipeline. A planned export worker was not built.",
        tradeoff: "The README notes that a very large export briefly pauses interaction, and thumbnails and export share one GPU context."
      },
      {
        decision: "Build looks as original slider, curve, HSL and effect settings applied as a layer with an intensity control.",
        why: "The user's own adjustments survive under any look, intensity is a true blend, and the repository bundles no third-party LUT files.",
        tradeoff: "A look can only express what the sliders, curves and effects can express. A .cube LUT parser and GPU sampler exist but are not connected to any preset or control."
      }
    ],
    failureStates: [
      {
        trigger: "The browser has no WebGL2, or the GPU renderer fails to start.",
        response: "A 2D canvas still shows the photo with an alert such as 'This browser cannot use GPU effects. Pixy needs WebGL2 to edit photos.' No adjustments are possible."
      },
      {
        trigger: "The WebGL context is lost during a session.",
        response: "The editor builds a new renderer from the same edit. If the context is lost four times within a minute, it stops and shows 'The graphics context was lost. Reload the page to continue editing.'"
      },
      {
        trigger: "The file is unsupported, corrupt, above 120 megapixels, or runs out of memory while decoding.",
        response: "Decoding throws a typed error with plain text, for example 'This file is not a supported image. Use JPEG, PNG, WebP or AVIF.', and the home page shows it in an alert region. A crashed decode worker rejects pending decodes with 'The image decoder crashed. Try a smaller image.'"
      },
      {
        trigger: "Browser storage is full while creating or saving a project.",
        response: "The user sees 'Local storage is full. Export or remove old projects before continuing.' If the project record cannot be saved, the files already written are deleted, and autosave shows the error in place of 'Saved on this device'."
      },
      {
        trigger: "A project's original photo was cleared by the browser, or the record is unreadable or from a newer version.",
        response: "Opening it shows 'Could not open this project' with an explanation and a 'Back to projects' button, and the project list skips unreadable records."
      }
    ],
    performance: [
      {
        strategy: "Edit a preview sized for the device",
        detail: "The working size is the smallest of the source size, a 2200 px cap, a device-memory cap of 1400 px or 1800 px, the screen size with headroom, and the GPU texture limit. The full-resolution bitmap is closed right after decode."
      },
      {
        strategy: "Do the minimum per frame",
        detail: "Changes are batched into one animation frame, the detail and finish passes are skipped when their settings are zero, the 1024-entry curve table is rebuilt only when the curve changes, and render textures are reused until their size changes."
      },
      {
        strategy: "Compute glow at low resolution",
        detail: "Bloom and halation are thresholded into a target downsampled by a factor between 2 and 16, then blurred with a 9-tap separable Gaussian. In export every tile reuses the same low-resolution glow."
      },
      {
        strategy: "Split the GPU engine from the rest",
        detail: "PixiJS sits in its own chunk. The home page shows its photo first, then fetches PixiJS to draw the looks. The editor loads on demand, decoding and histogram binning run in workers, and look thumbnails render one per frame only when scrolled near view."
      }
    ],
    results: [
      "Pixy imports a photo, edits it with eight tools and 39 looks with undo, hold-to-compare and a before-and-after line, and is built to export JPEG, PNG or WebP, in tiles when the image is larger than one GPU render target, where the browser can encode the format.",
      "Projects autosave to the device and reopen from a project list, and the app is set up as an installable PWA that updates only when the user chooses 'Update now'."
    ],
    limitations: "Pixy needs WebGL2: there is no CPU fallback. I have no automated test for recovering a lost graphics context. Masks, layers and LUT looks exist only as types or unused code so far. My tiled-export seam test samples a single row, so it cannot prove seam-free output, and I have not yet recorded testing on real devices.",
    sources: [
      {
        label: "Project README",
        path: "README.md"
      },
      {
        label: "GPU renderer",
        path: "src/engine/renderer/PhotoRenderer.ts"
      },
      {
        label: "Export and tiling",
        path: "src/features/export/exportImage.ts"
      },
      {
        label: "Tile sizing",
        path: "src/features/export/sizing.ts"
      },
      {
        label: "Tiled export test",
        path: "tests/e2e/milestone7.spec.ts"
      }
    ]
  }
];

export function getCaseStudy(slug: string) {
  return caseStudies.find((study) => study.slug === slug);
}
