/**
 * MusicBrainz and Discogs require a User-Agent that names the application and
 * gives a contact. AUTORIP_CONTACT (optional) replaces the project address
 * with your own web page or mail address: it is sent to these two services.
 */
const CONTACT = process.env.AUTORIP_CONTACT || "https://github.com/ian-s-mountain/AutoRip";

export const USER_AGENT = `AutoRip/1.0 (${CONTACT})`;
