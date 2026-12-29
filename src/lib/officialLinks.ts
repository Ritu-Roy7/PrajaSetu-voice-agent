import { AP_PORTALS } from '../data/andhraPradesh';

export interface DirectLink {
  name: string;
  url: string;
}

export const OFFICIAL_HOST_RE_SOURCE =
  '(?:(?:[a-z0-9-]+\\.)+(?:gov\\.in|nic\\.in|ap\\.gov\\.in|apcfss\\.in)|(?:www\\.)?(?:apepdcl|apcpdcl|apspdcl)\\.in|(?:www\\.)?apeasternpower\\.com)';

const KNOWN_DISCOM_AND_GOV_HOST_RE = new RegExp(
  `\\b${OFFICIAL_HOST_RE_SOURCE}(?:\\/[^\\s),.;<>*"'\`]*)?`,
  'gi'
);

const PORTAL_KEYWORD_MATCHERS: Array<{ pattern: RegExp; portalId: string }> = [
  { pattern: /\bmeeseva\b|\bap\s*seva\b|మీసేవ|మీ సేవ/i, portalId: 'meeseva' },
  { pattern: /\bgsws\b|\bsachivalayam\b|సచివాలయం|grama\s*\/?\s*ward/i, portalId: 'gsws' },
  { pattern: /\bmeebhoomi\b|మీభూమి|మీ భూమి|\badangal\b|అడంగల్|\b1-?b\b/i, portalId: 'meebhoomi' },
  { pattern: /\bsspensions?\b|\bntr\s*bharosa\b|ఎన్టీఆర్\s*భరోసా|పెన్షన్|\bpension(?:s)?\b/i, portalId: 'sspensions' },
  { pattern: /\bpgrs\b|\bmeekosam\b|\bspandana\b|మీకోసం|స్పందన|ఫిర్యాదు|\bgrievance(?:s)?\b/i, portalId: 'pgrs' },
  { pattern: /\bcdma\b|\bmunicipal(?:ity|ities)?\b|మున్సిపల్|\bbirth\s*certificate\b|జనన\s*ధృవీకరణ/i, portalId: 'cdma' },
  { pattern: /\bswarna\s*panchayat\b|స్వర్ణ\s*పంచాయతీ|\bgram\s*panchayat\b|గ్రామ\s*పంచాయతీ/i, portalId: 'swarnapanchayat' },
  { pattern: /\bjnanabhumi\b|జ్ఞానభూమి|\bscholarship(?:s)?\b|స్కాలర్/i, portalId: 'jnanabhumi' },
  { pattern: /housing\.ap\.gov\.in|\bap\s*housing\b|గృహ\s*నిర్మాణ|\bhousing\s*scheme(?:s)?\b/i, portalId: 'housing' },
  { pattern: /\bepds\b|\baepds\b|\baepos\b|\bsmart-?pds\b|\bration\s*card\b|\brice\s*card\b|రేషన్|రైస్\s*కార్డు/i, portalId: 'epds' },
  { pattern: /\bdistrict\s*portal\b|\bcollectorate\b|కలెక్టరేట్/i, portalId: 'ap-districts' },
  { pattern: /\bapepdcl\b|\bapeasternpower\b/i, portalId: 'apepdcl' },
  { pattern: /\bapcpdcl\b/i, portalId: 'apcpdcl' },
  { pattern: /\bapspdcl\b/i, portalId: 'apspdcl' },
];

export function normalizePortalUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  let cleaned = rawUrl.trim().replace(/[.,;>)\]"'*`:]+$/, '');
  if (!cleaned) return null;

  if (/^(javascript|data|vbscript|file):/i.test(cleaned)) {
    return null;
  }

  if (!/^https?:\/\//i.test(cleaned)) {
    if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/.*)?$/i.test(cleaned)) {
      cleaned = `https://${cleaned}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    // Ignore internal search-grounding redirect links
    if (host === 'vertexaisearch.cloud.google.com') return null;

    // Canonicalize legacy/dead AP portal URLs to verified official endpoints
    if (host === 'apepdcl.in') return 'https://www.apeasternpower.com/';
    if (
      host === 'ap.meeseva.gov.in' ||
      host === 'meeseva.ap.gov.in' ||
      host === 'onlineap.meeseva.gov.in'
    ) {
      return 'https://apseva.ap.gov.in/';
    }
    if (
      host === 'epds2.ap.gov.in' ||
      host === 'epds1.ap.gov.in' ||
      host === 'epds.ap.gov.in' ||
      host === 'epdsap.ap.gov.in' ||
      host === 'aepds.ap.gov.in' ||
      host === 'epos.ap.gov.in' ||
      host === 'civilsupplies.ap.gov.in'
    ) {
      return 'https://aepos.ap.gov.in/';
    }
    if (host === 'aepos.ap.gov.in' && /\/src_trans_int/i.test(parsed.pathname)) {
      return 'https://aepos.ap.gov.in/';
    }
    if (host === 'swarnapanchayat.ap.gov.in') {
      return 'https://swarnapanchayat.apcfss.in/';
    }
    if (host === 'gsws.ap.gov.in' || host === 'sgsw.ap.gov.in') {
      return 'https://bm-sgsw.ap.gov.in/BM/';
    }
    if (host === 'pgrs.ap.gov.in') {
      return 'https://meekosam.ap.gov.in/';
    }

    // Upgrade known AP government & DISCOM links to HTTPS
    if (
      host.endsWith('.gov.in') ||
      host.endsWith('.nic.in') ||
      host === 'apcpdcl.in' ||
      host === 'apspdcl.in' ||
      host === 'apeasternpower.com' ||
      host === 'apcfss.in'
    ) {
      parsed.protocol = 'https:';
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

export function safeHostname(rawUrl: string): string {
  const normalized = normalizePortalUrl(rawUrl);
  if (!normalized) return rawUrl;
  try {
    return new URL(normalized).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

/**
 * Extracts verified clickable direct links from any voice transcript or text reply,
 * combining explicit URLs/markdown links with mentioned AP government portals.
 */
export function extractOfficialLinks(
  text: string,
  existingCitations: Array<{ url: string; title?: string }> = []
): DirectLink[] {
  const map = new Map<string, DirectLink>();

  const add = (urlRaw: string, label?: string) => {
    const normalized = normalizePortalUrl(urlRaw);
    if (!normalized) return;
    const hostKey = safeHostname(normalized).toLowerCase();
    const matchedPortal = AP_PORTALS.find(
      (p) => safeHostname(p.url).toLowerCase() === hostKey
    );
    const dedupeKey = matchedPortal ? `portal:${matchedPortal.id}` : `host:${hostKey}`;
    if (!map.has(dedupeKey)) {
      const cleanLabel = label?.replace(/^\*+|\*+$/g, '').trim();
      const labelLooksLikeUrl = cleanLabel ? /^https?:\/\//i.test(cleanLabel) : false;
      map.set(dedupeKey, {
        name:
          cleanLabel && !labelLooksLikeUrl
            ? cleanLabel
            : matchedPortal?.name || hostKey,
        url: normalized,
      });
    }
  };

  for (const c of existingCitations) {
    add(c.url, c.title);
  }

  // 1. Markdown links [label](url)
  const mdLinkRe = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|(?:[a-z0-9-]+\.)+(?:gov\.in|nic\.in|in|com)[^\s)]*)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = mdLinkRe.exec(text)) !== null) {
    add(match[2], match[1]);
  }

  // 2. Explicit full URLs
  const fullUrlRe = /https?:\/\/[^\s)>,*"'`]+/gi;
  while ((match = fullUrlRe.exec(text)) !== null) {
    add(match[0]);
  }

  // 3. Bare .gov.in / .nic.in / DISCOM hostnames
  KNOWN_DISCOM_AND_GOV_HOST_RE.lastIndex = 0;
  while ((match = KNOWN_DISCOM_AND_GOV_HOST_RE.exec(text)) !== null) {
    add(match[0]);
  }

  // 4. Mentioned official AP portals (crucial for voice transcripts that only name the portal)
  const isPensionContext = /\bpension(?:s)?\b|పెన్షన్|ntr\s*bharosa/i.test(text);
  for (const item of PORTAL_KEYWORD_MATCHERS) {
    if (item.pattern.test(text)) {
      const portal = AP_PORTALS.find((p) => p.id === item.portalId);
      if (portal) {
        add(portal.url, portal.name);
      }
    }
  }
  // Only add CDMA for "death certificate" when the reply is NOT primarily about pensions
  if (
    !isPensionContext &&
    /\bdeath\s*certificate\b|మరణ\s*ధృవీకరణ/i.test(text)
  ) {
    const cdma = AP_PORTALS.find((p) => p.id === 'cdma');
    if (cdma) add(cdma.url, cdma.name);
  }

  return Array.from(map.values()).slice(0, 5);
}
