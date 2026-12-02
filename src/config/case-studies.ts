import type { ProjectCaseStudy } from "./project-types";

// Reading-page content stays out of the client bundle. Claims are grounded
// in the project implementations listed under each study's sources.
export const caseStudies: readonly ProjectCaseStudy[] = [
  {
    slug: "takar",
    positioning: "A local-first till, kitchen ticket system and stock ledger for a single cafe or restaurant.",
    role: [
      "Sole developer, client to database",
      "Built with AI coding agents"
    ],
    status: "Working implementation with a demo that runs entirely on the device; project docs name a Cloudflare Workers deployment, which the repository lists as not verified.",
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
            detail: "A Vite and React 19 single-page app with TanStack Router. Screens generally read live from IndexedDB through useLiveQuery, and the till, login screen and app shell load first while 17 other screens are lazy imports."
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
            detail: "The device pulls from its cursor minus a 10-second overlap and upserts by id, keeping local orders, shifts and counts that still have a pending operation. The same answer carries server time and the device's pairing state, and polling runs every 5 s on stations, 10 s on the till and 30 s on laptops while the page is visible."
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
        response: "The action is already saved on the device and its operation stays pending, retried with exponential back-off and random jitter. The shell shows 'Offline', 'Tersimpan di perangkat' (saved on this device) or 'Belum sinkron' (not synced yet), and actions that need the server answer 'Tindakan ini perlu koneksi server' (this action needs a server connection)."
      },
      {
        trigger: "The server commits an operation but the acknowledgement is lost.",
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
        detail: "Screens subscribe to IndexedDB and commands write locally, while sync runs in the background on a timer, on the online event and when the tab becomes visible. No latency figure is recorded in the repository."
      },
      {
        strategy: "Route-level code splitting with a bundle gate",
        detail: "The till, the login screen and the app shell are in the initial bundle, and 17 other screens are lazy imports. A measure script targets 250 KiB and fails the build above 300 KiB of gzipped initial JavaScript."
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
    limitations: "The repository does not record the outcome of a pilot, any restaurant using Takar in production, or user numbers. Its documented test results are out of date, and nothing in it shows that the current tests pass. Real Android tablets, the hosted database under load and the deployment as served are listed as unverified. Printing is unconfirmed on hardware, including an ESC/POS path through the RawBT app. Clearing site data destroys unsynced work. Recipe stock is an estimate until a physical count, and a refund never restores stock.",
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
    status: "Code implements sign-in, shared workspaces, ledger, budgets, reports and exports; configured for Cloudflare Workers, with a live deploy not verified in the repository.",
    overview: "Arus is a phone-first web app for a household or a small group of invited people who want one shared record of their money. It records income, expenses and transfers in whole rupiah across cash, bank and e-wallet accounts, with monthly budgets and reports. There is no application server. The browser talks to Postgres through Supabase with a publishable key, so the database itself has to decide who may read or change a row and what a valid row is. That is the hard part.",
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
                detail: "The sign-in screen offers Google sign-in."
              },
              {
                label: "Email not verified",
                detail: "bootstrap_me() reports the person as not approved and creates no workspace. The gate shows \"Verify your email address\"."
              },
              {
                label: "Supabase not configured",
                detail: "With the variables absent, the app shows \"Supabase is not configured\". A variable that exists but is empty builds a bundle that renders a blank page."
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
        detail: "Queries go stale after 30 seconds, are kept for 5 minutes and re-run when the window regains focus. A previous month's result stays on screen only if it came from the same workspace, and in-flight requests are cancelled on a workspace switch."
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
      "A household can share a workspace through single-use, expiring invitations with owner, editor and viewer roles, and a quick-add endpoint parses the text of a bank receipt sent from an iPhone Shortcut."
    ],
    limitations: "The repository does not prove a live deployment; hosted Google sign-in and a Cloudflare deploy were not verified. The only recorded test run predates the current tests, which have no recorded results, and the repository records that layouts were compiled but not visually inspected. The bundle is one unsplit chunk. Receipt parsing is tuned for BCA-style receipts. Git shows one author on every commit, with coding-agent tooling in the repository. No usage or performance numbers exist.",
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
    status: "Studio, renderer and edge worker are configured as three Cloudflare Workers, and all nine roadmap milestones are marked done; the repository does not prove a live deployment.",
    overview: "SiteOS is a headless CMS and visual site builder for the owners and marketing staff of small and medium businesses. Owners build pages from 24 typed section types, such as Hero, Menu and Opening hours, and edit copy, layout variant and theme in a three-panel Studio with a live preview. Sixteen business packs, from café to law firm, propose a starting site. The hard part is keeping the preview true to the public page, and keeping a draft apart from the version visitors see until the owner publishes.",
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
      solution: "The Studio embeds the renderer's own preview shell in an iframe. Both sides check the exact origin of every message and validate it with shared Zod schemas. The shell posts the draft to a render route on its own origin, which renders it with Site.astro and PageRenderer.astro, and swaps the returned main element into place. The preview still differs in small ways. It uses the draft theme, a fixed site name, noindex headers, and a striped placeholder for an invalid section that the public route skips.",
      steps: [
        "The iframe loads the preview shell and announces that it is ready to the configured Studio origin.",
        "The Studio ignores any message from another origin, from another window, or that fails its schema.",
        "Content and theme changes send a render after a 120 ms debounce, and selection changes only move the outline, with no re-render.",
        "The render route accepts only POST, validates the payload again and renders the page with the same Astro section components as the public site.",
        "The shell parses the returned HTML with DOMParser, adds missing stylesheets and replaces its content, and a sequence counter drops responses that a newer render has superseded.",
        "A click in the preview finds the nearest section and field and focuses that field in the Studio inspector."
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
        response: "The section is kept and flagged. The preview shows a striped notice, public pages skip it, and the Publish dialog refuses to publish."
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
        detail: "The URLs of WebP variants at 1920, 960 and 320 px are stored in the section, so the page emits srcset with explicit width and height and no database lookup. Only the first section's media loads eagerly."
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
      "The Studio can also start a multi-page site from a business pack, switch among seven theme presets without changing content, upload images and collect form submissions."
    ],
    limitations: "The history is 21 commits over two days from one git author, 20 of them with a co-author trailer. Nothing in the repository proves a live deployment or any users. Image uploads were checked only against a local R2 simulation. Database and end-to-end tests skip without secrets, and no CI is tracked. There is no real-time collaboration, no custom domains, and the interface is English only.",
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
    status: "Runs in the browser; import, eight editing tools including 39 looks, undo, autosave and export are implemented in source, and the repository configures a Cloudflare Worker deploy but does not prove a live site.",
    overview: "Pixy is a photo editor that runs in a browser tab. It imports JPEG, PNG, WebP and, where the browser decodes it, AVIF files. It edits them on the GPU through WebGL2 and exports the result without sending the photo to a server. Its stated audience is people who want to edit personal photos without an account or upload, on ordinary Android phones first and desktop second. The hard part is doing a server's work in a phone browser, including exporting images larger than one GPU render target.",
    problem: "The README's goal is strong editing and film looks without sending private photos to a server. Decoding, rendering, export and storage all happen in a browser tab, and the README names ordinary Android phones as the first target. Large files must be decoded within a size cap and fail with a clear message when memory runs out. Slider drags must stay interactive on a limited GPU. Exports can be larger than one GPU render target. Projects must persist with no backend.",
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
            detail: "A look is blended onto the user's own settings as base plus preset times intensity, with curves interpolated toward the preset curve. Look thumbnails are drawn by the same renderer from a 200 px copy of the preview."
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
        decision: "A hand-written 37-line store built on useSyncExternalStore instead of a state library.",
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
        response: "The editor shows 'The graphics context was lost. Reload the page to continue editing.' There is no automatic restore."
      },
      {
        trigger: "The file is unsupported, corrupt, above 120 megapixels, or runs out of memory while decoding.",
        response: "Decoding throws a typed error with plain text, for example 'This file is not a supported image. Use JPEG, PNG, WebP or AVIF.', and the home page shows it in an alert region. A crashed decode worker rejects pending decodes with 'The image decoder crashed. Try a smaller image.'"
      },
      {
        trigger: "Browser storage is full while creating or saving a project.",
        response: "The user sees 'Local storage is full. Export or remove old projects before continuing.' A failed create deletes the files it already wrote, and autosave shows the error in place of 'Saved on this device'."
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
        strategy: "Load the GPU engine only where it is used",
        detail: "PixiJS sits in its own chunk loaded on the editor route, presets load on demand, decoding and histogram binning run in workers, and look thumbnails render one per frame only when scrolled near view."
      }
    ],
    results: [
      "Pixy imports a photo, edits it with eight tools and 39 looks with undo and a hold-to-compare view, and is built to export JPEG, PNG or WebP, in tiles when the image is larger than one GPU render target, where the browser can encode the format.",
      "Projects autosave to the device and reopen from a project list, and the app is set up as an installable PWA that updates only when the user chooses 'Update now'."
    ],
    limitations: "All 8 commits fall on one day, and 6 carry a co-author trailer naming an AI model. WebGL2 is required, with no CPU fallback or context-loss recovery. Masks, layers and LUT looks exist only as types or unused code. The tiled-export seam test samples a single row and cannot prove seam-free output. No CI or test results are committed, and nothing records real-device testing, a live deployment or users.",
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
