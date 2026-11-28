import { strToU8, zipSync } from 'fflate';

import { readCsv, readXlsx } from '../src/lib/sheet';

test('csv: quotes, doubled quotes, commas and Windows line ends', () => {
  expect(readCsv('pincode,area\r\n452010,"Vijay Nagar, Indore"\r\n452016,"Scheme ""54"""\r\n')).toEqual([
    ['pincode', 'area'], ['452010', 'Vijay Nagar, Indore'], ['452016', 'Scheme "54"'],
  ]);
});

const book = (sheet: string, shared?: string) =>
  zipSync({
    'xl/workbook.xml': strToU8('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`),
    ...(shared ? { 'xl/sharedStrings.xml': strToU8(`<sst>${shared}</sst>`) } : {}),
  });

test('xlsx: shared strings, inline strings, numbers and gaps between cells', () => {
  const bytes = book(
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
      '<row r="2"><c r="A2"><v>452010</v></c><c r="C2" t="inlineStr"><is><t>Scheme 54</t></is></c></row>',
    '<si><t>pincode</t></si><si><r><t>ar</t></r><r><t>ea</t></r></si>',
  );
  expect(readXlsx(bytes)).toEqual([['pincode', 'area'], ['452010', undefined, 'Scheme 54']]);
});

test('xlsx: a file that is not a workbook says so', () => {
  expect(() => readXlsx(strToU8('not a zip'))).toThrow('This is not a valid .xlsx file.');
});
