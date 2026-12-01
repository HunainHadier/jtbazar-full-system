import { describe, expect, it } from 'vitest';
import { parseCsv, serializeCsv } from '../src/utils/csv';

describe('Vendor CSV codec', () => {
  it('round-trips commas, quotes, newlines and Unicode using UTF-8 CSV', () => {
    const value = 'کپڑا, "خاص"\ndescription';
    const serialized = serializeCsv([['name', 'description'], ['product', value]]);
    expect(serialized.charCodeAt(0)).toBe(0xfeff);
    expect(parseCsv(serialized.replace(/^\uFEFF/, ''))).toEqual([['name', 'description'], ['product', value]]);
  });

  it.each(['=1+1', '+SUM(A1:A2)', '-2+3', '@cmd'])('neutralizes spreadsheet formula value %s', value => {
    const output = serializeCsv([['value'], [value]]);
    expect(parseCsv(output.replace(/^\uFEFF/, ''))[1][0]).toBe(`'${value}`);
  });

  it('rejects malformed quoted CSV', () => {
    expect(() => parseCsv('name,description\nitem,"unfinished')).toThrow('unclosed quoted field');
  });
});
