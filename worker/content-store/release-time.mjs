const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
});

// The cache marker is independent of the two human-readable release dates.
export function stampTime(html, id, timestamp, label) {
  const marker = new RegExp('(<time id="' + id + '" datetime=")[^"]*("([^>]*>))[^<]*(</time>)');
  return html.replace(marker, (_, start, end, attrs, close) =>
    start + timestamp + end + label + formatter.format(new Date(timestamp)) + close);
}
