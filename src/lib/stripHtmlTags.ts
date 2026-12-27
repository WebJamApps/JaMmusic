// Remove text from each opening angle bracket through the next closing bracket.
export function stripHtmlTags(text: string): string {
  let result = '';
  let position = 0;
  while (position < text.length) {
    const start = text.indexOf('<', position);
    if (start === -1) return result + text.slice(position);
    const end = text.indexOf('>', start + 1);
    if (end === -1) return result + text.slice(position);
    result += text.slice(position, start);
    position = end + 1;
  }
  return result;
}
