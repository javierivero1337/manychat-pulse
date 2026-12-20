import { createHash } from "node:crypto";
import { upsertDoc } from "../store/docs.js";
import type { Db } from "../store/types.js";

const HELP = "https://help.manychat.com/en/articles/";

// Reviewed summaries of selected official guidance. This is a starter corpus, not a crawl of the Help Center.
export const MANYCHAT_GUIDES = [
  {
    path: "17741911-follow-to-dm-on-instagram-say-hi-to-new-followers-beta",
    title: "Follow to DM on Instagram",
    text: "Meta controls availability and reviews eligibility regularly. The beta requires the Unified Instagram onboarding flow, and eligibility is separate from plan tier. The trigger runs once per follower, and Meta limits a recipient to one Follow to DM message per week. The opening message can ask the user to tap a button before the follow-up DM with links is sent.",
  },
  {
    path: "17741923-instagram-automation-troubleshooting",
    title: "Instagram automation troubleshooting",
    text: "The Refresh Permissions screens differ for old and new Instagram API connections. The guide describes checks specific to each connection, including the professional account type, access to messages, and Facebook Page control when applicable. The screenshots illustrate which authorization experience the account uses.",
  },
  {
    path: "17741913-can-t-connect-instagram-to-manychat",
    title: "Instagram connection troubleshooting",
    text: "For connection loops, confirm the account is professional, allow connected tools to access Instagram messages, and refresh permissions. The guide treats pending access requests and attempts to connect an already linked Instagram account as separate cases.",
  },
  {
    path: "17741896-general-automation-troubleshooting",
    title: "General automation troubleshooting",
    text: "If publishing fails, inspect Flow Builder for unattached steps, empty blocks, or missing attachments. Publishing can also fail when a Free plan flow includes paid features. The guide covers missing default replies, keywords, sequences, and automations connected to triggers.",
  },
  {
    path: "17742185-common-issues-during-whatsapp-sign-up-and-how-to-fix-them",
    title: "WhatsApp sign-up troubleshooting",
    text: "This guide addresses onboarding and registration problems when connecting a WhatsApp number to Manychat. Treat an onboarding error separately from a delivery or trigger problem on an already connected number.",
  },
  {
    path: "17742044-set-up-your-first-tiktok-automation-in-manychat-user-sends-a-message",
    title: "TikTok user-message trigger setup",
    text: "This guide covers the TikTok automation triggered when a user sends a message. It is a reference for configuring the trigger and connecting an automation, rather than a diagnosis of an ongoing delivery issue.",
  },
  {
    path: "17741932-can-t-connect-facebook-to-manychat",
    title: "Facebook connection troubleshooting",
    text: "This guide covers issues connecting Facebook to Manychat. Check its Facebook Page access and permission guidance for connection failures. A Page connection problem is distinct from an automation that fails after the channel is connected.",
  },
].map((guide) => ({ ...guide, url: HELP + guide.path }));

export function seedManychatGuides(db: Db, at: string) {
  for (const guide of MANYCHAT_GUIDES) {
    upsertDoc(db, {
      path: guide.url, title: guide.title, section: "Manychat Help Center", markdown: guide.text,
      hash: createHash("sha256").update(guide.text).digest("hex"), fetchedAt: at,
    });
  }
}
