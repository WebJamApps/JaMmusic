import { stripHtmlTags } from 'src/lib/stripHtmlTags';

describe('stripHtmlTags', () => {
  it('removes tags and preserves incomplete text as the previous pattern did', () => {
    expect(stripHtmlTags('before <b>bold</b> after')).toBe('before bold after');
    expect(stripHtmlTags('before <<b>after <unfinished')).toBe('before after <unfinished');
    expect(stripHtmlTags('plain')).toBe('plain');
    expect(stripHtmlTags('')).toBe('');
    expect(stripHtmlTags('<'.repeat(5000))).toBe('<'.repeat(5000));
  });
});
