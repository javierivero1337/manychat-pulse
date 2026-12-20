const HELP = "https://help.manychat.com/en/articles/";
const THEMES = [
  { name: "Follow to DM", pattern: /follow(?:er)?s? to dm|say hi to (?:new )?followers?|welcome new followers/i,
    guide: ["Follow to DM eligibility and setup", HELP + "17741911-follow-to-dm-on-instagram-say-hi-to-new-followers-beta"] },
  { name: "Connection and permissions", pattern: /permission|oauth|refresh permissions|(?:re)?connect(?:ion|ing|ed)?|permis[oõ]|conect/i,
    guide: ["Instagram connection troubleshooting", HELP + "17741913-can-t-connect-instagram-to-manychat"] },
  { name: "Message delivery", pattern: /deliver|not send|won.t send|not receiv|missing (?:dm|message)|drop(?:s|ped)? .{0,20}link|mensagem não|mensajes? no/i,
    guide: ["Instagram automation troubleshooting", HELP + "17741923-instagram-automation-troubleshooting"] },
  { name: "Triggers and automations", pattern: /trigger|keyword|automation|automa[cç]|flow builder/i,
    guide: ["General automation troubleshooting", HELP + "17741896-general-automation-troubleshooting"] },
  { name: "Billing and plans", pattern: /bill|refun|subscription|pricing|cancel|pagamento|cobro|assinatura|suscrip/i },
  { name: "Inbox and routing", pattern: /inbox|routing|live ?chat|bandeja/i },
  { name: "Integrations and API", pattern: /webhook|api\b|integration|zapier|conversion(?:s)? api|integraci/i },
  { name: "Access and account setup", pattern: /access|login|sign.up|account|cuenta|conta/i },
];

export function signals(title: string, body: string) {
  const text = `${title}\n${body}`;
  const theme = THEMES.find(({ pattern }) => pattern.test(title)) ?? THEMES.find(({ pattern }) => pattern.test(body));
  const problem = /(?:not|no longer) (?:work|send|trigger)|stopped (?:working|firing|sending|receiving|responding)|doesn.t|don.t|won.t|fail|error|unable|can.t|cannot|issue|problem|broken|no funciona|não funciona|falha|problema|erro/i.test(text);
  const temporal = /used to|stopped (?:working|firing|sending|receiving)|no longer|since (?:the |an )?(?:update|release|migration)|after (?:the |an )?(?:updat|migrat|switch|reconnect)|before.{0,25}(?:now|after)|antes.{0,40}ahora|depois de atualiz/i.test(text);
  const request = /feature request|would (?:love|like) to see|please add|wish there (?:were|was)|seria ótimo (?:ter|adicionar)|me gustaría que (?:agregaran|añadieran)/i.test(text)
    || /\bshould\b[^.!?]{0,60}\b(?:counted|support|allow|include)\b/i.test(title);
  const missing: string[] = [];
  if (!/\b(?:when|today|yesterday|since|ago|utc|timestamp)\b|\b\d{4}-\d\d-\d\d\b/i.test(text)) missing.push("When it happened, with a time zone");
  if (!/\b(?:error|log|screenshot|expected|instead|actual)\b/i.test(text)) missing.push("Expected result and any exact error");
  if (!/\b(?:step|trigger|keyword|flow|automat)\w*/i.test(text)) missing.push("Steps or automation setup needed to reproduce");
  return { theme: theme?.name ?? "Other", guide: theme?.guide ?? null, problem, temporal, request, missing };
}

export function referenceGuide(theme: string, channel: string | null, fallback: string[] | null): string[] | null {
  if (theme === "Connection and permissions") {
    if (channel === "Instagram") return fallback;
    if (channel === "WhatsApp") return ["WhatsApp sign-up troubleshooting", HELP + "17742185-common-issues-during-whatsapp-sign-up-and-how-to-fix-them"];
    if (channel === "Messenger") return ["Facebook connection troubleshooting", HELP + "17741932-can-t-connect-facebook-to-manychat"];
    return null;
  }
  if (theme === "Message delivery" && channel !== "Instagram") return null;
  if (theme === "Triggers and automations" && channel === "TikTok") {
    return ["TikTok message trigger setup", HELP + "17742044-set-up-your-first-tiktok-automation-in-manychat-user-sends-a-message"];
  }
  return fallback;
}
