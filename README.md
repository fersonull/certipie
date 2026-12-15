# certipie.

Generate certificates from one design and an Excel file. Everything runs in the browser; files are not uploaded.

1. Upload the design (PNG, JPG or PDF first page), with the name area left blank.
2. Upload the data (.xlsx, .xls, .csv). The first row is the headers.
3. Add tags such as {{ name }}, drag them into place and adjust them in Settings: font, **bold**, *italic*, __underline__, paragraphs and justification. Undo with Ctrl+Z, redo with Ctrl+Shift+Z.
   - Certificates that differ by type: pick a column under "Different design by column", then give each value its own design. A value without a design is skipped.
   - Press ? in the app for keyboard shortcuts. Scroll to zoom.
   - Designs, the spreadsheet and tags are saved in this browser. "Clear saved work" removes them.
   - Generate PDF lets you name the file, choose which rows to make and preview any of them.
4. Generate certificates.pdf, one page per person.

Commands: npm run dev, npm test, npm run build.

Built with Next.js and [Arc UI](https://uiarc.dev). Fonts in public/fonts are under the SIL Open Font License.
