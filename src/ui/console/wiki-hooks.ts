/** THE WIKI, told to the kit at the start: how a handle finds its page, and how a page is opened. @see WikiBook, WikiRoot */
type WikiHooks = { pageFor: (hint: string) => string | undefined; open: (page: string) => void; title: (page: string) => string | undefined };
let hooks: WikiHooks | null = null;

export const registerWiki = (h: WikiHooks) => { hooks = h; };
export const wikiHooks = () => hooks;
