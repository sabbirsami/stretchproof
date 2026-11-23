// Which URLs count as "local" for the guard and for `stretchproof scan --local-only`.
// Plain Node, no dependencies; also bundled into the CLI so both sides apply the same rule.
//
// Local: localhost, *.localhost (browsers resolve it to loopback without DNS), loopback, 0.0.0.0/::,
// RFC 1918 private IPv4, IPv6 unique-local fc00::/7, and IPv4-mapped IPv6 forms of those.
// Not local: everything else, including link-local 169.254.0.0/16 (cloud metadata services) and
// any other hostname, whatever it resolves to, so a DNS answer can never turn a name into "local".

function isLocalIPv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n > 255)) return false;
  if (a === 0 && b === 0 && c === 0 && d === 0) return true;
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function isLocalIPv6(host) {
  if (host === '::1' || host === '::') return true;
  // IPv4-mapped: ::ffff:127.0.0.1, which WHATWG URL normalises to ::ffff:7f00:1.
  const mapped = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(host);
  if (mapped) {
    if (mapped[1]) return isLocalIPv4(mapped[1]);
    const hi = parseInt(mapped[2], 16);
    const lo = parseInt(mapped[3], 16);
    return isLocalIPv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const first = parseInt(host.split(':')[0] || '0', 16);
  return (first & 0xfe00) === 0xfc00; // fc00::/7 unique local
}

export function isLocalHost(hostname) {
  const host = String(hostname).toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  return host.includes(':') ? isLocalIPv6(host) : isLocalIPv4(host);
}

export function isLocalUrl(url) {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && isLocalHost(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Chromium proxy settings that let only local hosts through: every other request (navigations,
 * redirects at any hop, subresources) goes to a closed port and fails before leaving the machine.
 */
export const LOCAL_ONLY_PROXY = {
  server: 'http://127.0.0.1:9',
  bypass: '<-loopback>,localhost,*.localhost,127.0.0.0/8,0.0.0.0,[::1],10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,[fc00::]/7',
};
