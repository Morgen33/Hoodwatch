import { PlainPage, CONTACT_EMAIL } from "@/components/SiteFooter";

export const metadata = {
  title: "Privacy — Tapped In",
  description: "What the Tapped In Chrome extension and website collect, where it's stored, and how to get it deleted.",
};

export default function Privacy() {
  return (
    <PlainPage>
      <h1 className="text-3xl font-black tracking-tight">Privacy Policy</h1>
      <p className="muted">Last updated December 15, 2026. Plain English, because you should be able to read it.</p>

      <div className="card space-y-2">
        <div className="font-bold">The short version</div>
        <ul className="list-disc pl-5 space-y-1">
          <li>Tapped In is a Chrome extension plus a website. While you are in an X Space, the extension reads the Space&apos;s reactions and who is in it, and sends them to your own Tapped In dashboard.</li>
          <li>It only runs on x.com and twitter.com. It never posts, reacts, follows or sends anything into a Space or to X for you.</li>
          <li>We don&apos;t sell your data, don&apos;t show ads, and don&apos;t share it for anyone else&apos;s marketing.</li>
          <li>To have your data deleted, email <a className="link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</li>
        </ul>
      </div>

      <h2 className="text-lg font-bold pt-2">What Tapped In is</h2>
      <p>
        Tapped In helps X (Twitter) Space hosts see engagement in their Spaces: which accounts reacted with which emoji, how many
        people were listening over time, giveaways, and optional wallet allowlists. It is not affiliated with X Corp.
      </p>

      <h2 className="text-lg font-bold pt-2">What the Chrome extension reads and sends</h2>
      <p>Only while you are in an X Space on x.com or twitter.com, the extension reads what X already shows to everyone in that Space:</p>
      <ul className="list-disc pl-5 space-y-1">
        <li>
          <b>Reactions:</b> the emoji, the reacting account&apos;s public @handle, display name and X user ID, and the time. This
          includes your own reactions.
        </li>
        <li>
          <b>The Space:</b> its ID, title, state (live or ended), the host&apos;s and co-hosts&apos; handle, name and profile picture
          link, and the number of listeners over time.
        </li>
        <li>
          <b>Who was in it, as X shows it on the page:</b> the host, co-hosts, speakers and the listeners X lists (handle, display
          name, profile picture link, X user ID, role and when they joined). X only lists a sample of listeners, so this is never a
          complete audience list.
        </li>
        <li>
          <b>On-screen reactions:</b> when X&apos;s page doesn&apos;t send reactions in a form the extension can read, it counts the
          reaction emoji it sees animating inside the Space panel. Those are counted without a name.
        </li>
      </ul>
      <p>
        If you have saved your Tapped In key, this is sent to your Tapped In account (stored with Supabase, see below). If you haven&apos;t
        saved a key, the extension still shows live counts in the panel on your screen and nothing is sent anywhere.
      </p>

      <h3 className="font-bold pt-1">Other things the extension touches</h3>
      <ul className="list-disc pl-5 space-y-1">
        <li>
          <b>Your Tapped In key.</b> Stored in the extension&apos;s local storage in your browser. It is sent to Tapped In with each
          sync and with the plan check (see below). On our side we keep only a one-way hash of it, not the key itself.
        </li>
        <li>
          <b>Your plan check.</b> Every few minutes the extension asks tappedin.fun which plan your key is on (Free or Tapped In),
          sending the key and the extension&apos;s version number. The last answer is kept in the extension so a short outage doesn&apos;t lock you out mid-Space.
        </li>
        <li>
          <b>Update notice.</b> The plan check also tells the extension the newest version number, so it can say when an update is out. Nothing else comes back with it.
        </li>
        <li>
          <b>Error notes.</b> If syncing or the extension itself breaks, it can send a short note to Tapped In: the error text (up to 400 characters), the
          extension version and your key (so we know whose setup is affected). No Space content, handles or reactions are in it. At most one note per kind of error every 10 minutes, kept 30 days.
        </li>
        <li>
          <b>Handing over your key.</b> On tappedin.fun/dashboard pages the extension can receive a newly made key from the page, so you don&apos;t have to copy it. It accepts it only from tappedin.fun and only in the exact key format.
        </li>
        <li>
          <b>Unsent reactions.</b> If Tapped In can&apos;t be reached, reactions waiting to be sent are held in the browser&apos;s session storage until they go through or you close the browser. They are not kept after that.
        </li>
        <li>
          <b>X&apos;s Space chat.</b> To read reactions, the extension listens to X&apos;s own Space chat servers (pscp.tv) using the
          chat access X has already issued to your signed-in browser for that Space. That access code is held in memory while you are
          in the Space. It is not saved, and it is never sent to Tapped In. The extension only listens; it doesn&apos;t send chat messages.
        </li>
        <li>
          <b>Your X account ID.</b> To recognise your own reactions, the extension reads one value from X&apos;s cookie on x.com: your numeric
          account ID. It does not read or send any other cookie.
        </li>
        <li>
          <b>Small settings on x.com.</b> The panel&apos;s position and size, and a debug switch, are saved in your browser&apos;s local
          storage for x.com. The debug report is only copied to your clipboard if you press &quot;copy debug&quot;, and nothing sends it
          anywhere.
        </li>
      </ul>

      <h3 className="font-bold pt-1">What the extension does not collect</h3>
      <ul className="list-disc pl-5 space-y-1">
        <li>Your direct messages, timeline, posts, bookmarks, searches, followers or who you follow.</li>
        <li>Your X password or login session, or any cookie other than your account ID described above.</li>
        <li>The text of Space chat messages. Only reactions are read.</li>
        <li>Audio from a Space. Nothing is recorded.</li>
        <li>Your browsing history, or anything on sites other than x.com and twitter.com.</li>
      </ul>

      <h2 className="text-lg font-bold pt-2">What the website collects</h2>
      <ul className="list-disc pl-5 space-y-1">
        <li>
          When you sign in with X: your X handle, user ID, display name, profile image, and email if X provides it. X&apos;s sign-in
          also asks to read public posts, which we don&apos;t use. Tapped In never posts or sends DMs for you.
        </li>
        <li>The sign-in session cookies the site needs to keep you logged in. We don&apos;t run advertising or analytics trackers on the site.</li>
        <li>If you submit a wallet on a claim page: the public wallet address and chain you enter, linked to your X account, visible to that campaign&apos;s host.</li>
        <li>
          If you link a wallet to unlock Tapped In with HER ERA: the public wallet address, a signature proving you own it (a free
          message, no transaction), and which HER ERA tokens it holds. We check the public Ethereum blockchain daily to see whether
          you still hold them. We never get your private keys and can&apos;t move anything in your wallet.
        </li>
        <li>
          Like any website, our hosting provider sees ordinary request information such as IP address and browser type in server logs.
        </li>
      </ul>

      <h2 className="text-lg font-bold pt-2">Payments</h2>
      <p>
        Tapped In has a free plan and one paid plan at $10 a month, with a 14-day free trial that doesn&apos;t need a card up front.
        Payments are handled by Stripe. When you start a trial or subscribe, Stripe collects your email and, if you add one, your
        card. Your card number goes to Stripe, never to us. We keep your subscription status, plan, trial and renewal dates, and
        whether a promo code was used, so we know what to unlock. Stripe&apos;s privacy policy is at{" "}
        <a className="link" href="https://stripe.com/privacy" target="_blank" rel="noreferrer">stripe.com/privacy</a>.
      </p>

      <h2 className="text-lg font-bold pt-2">Where it&apos;s stored, and who we use</h2>
      <ul className="list-disc pl-5 space-y-1">
        <li><b>Supabase</b> holds the database (Spaces, reactions, listener counts, participants, accounts) and sign-in.</li>
        <li><b>Vercel</b> hosts the website and the plan-check service.</li>
        <li><b>Stripe</b> handles payments.</li>
        <li><b>X</b> handles sign-in with X. Your sign-in goes through X, not us.</li>
      </ul>
      <p>
        We use these providers to run the service and for nothing else. We don&apos;t sell data, don&apos;t use it for advertising, and
        don&apos;t use it to decide on credit or lending. Beyond the providers above, we only share data if the law requires it.
      </p>

      <h2 className="text-lg font-bold pt-2">Who can see Space data</h2>
      <p>
        Space data belongs to the host whose key sent it. Each host can only see data from their own Spaces and campaigns. A Space&apos;s
        page can be shared publicly, but that&apos;s off by default and the host switches it on. A public page shows the leaderboard
        (reactors&apos; handles, display names and totals), emoji counts and listener numbers for that Space.
      </p>
      <p>
        If you reacted in someone else&apos;s Space and that host uses Tapped In, your public handle, name and reactions in that Space
        can be in their dashboard. That is information X already showed to everyone in the room.
      </p>

      <h2 className="text-lg font-bold pt-2">How long we keep it</h2>
      <p>
        There is no automatic expiry yet. Space data stays in the host&apos;s account until it&apos;s deleted. Hosts can remove empty Spaces
        from their dashboard and export their data; anything else, or deleting the whole account, is by email request. We carry out a deletion request within 30 days of confirming it comes from the account owner. When an account
        is deleted, its Spaces, reactions, listener counts and participant lists go with it. Billing records may be kept as long as
        we need them for accounting, and Stripe keeps its own records under its policy. Making a new key on your dashboard switches the old
        one off, and uninstalling the extension removes the key stored in your browser.
      </p>

      <h2 className="text-lg font-bold pt-2">Your choices</h2>
      <ul className="list-disc pl-5 space-y-1">
        <li>Don&apos;t want anything sent? Leave the key out, or uninstall the extension.</li>
        <li>Host who wants your account and data deleted: email us from the address on your account, or with your X handle.</li>
        <li>Someone who reacted in a Space and wants your data removed from a host&apos;s dashboard: email us with your X handle and we&apos;ll remove it.</li>
      </ul>
      <p>
        Tapped In is for people 13 and older, the same as X. If we change this policy, the date at the top changes, and anything that
        collects new kinds of data will be described here before it ships.
      </p>

      <h2 className="text-lg font-bold pt-2">Contact</h2>
      <p>
        Questions or deletion requests:{" "}
        <a className="link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </PlainPage>
  );
}
