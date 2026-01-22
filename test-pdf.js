
const fs = require('fs');
const pdf = require('pdf-parse');

async function test() {
    console.log('Testing pdf-parse...');
    try {
        const dataBuffer = fs.readFileSync('sample.pdf');

        console.log('require("pdf-parse") returned type:', typeof pdf);

        if (typeof pdf === 'function') {
            const data = await pdf(dataBuffer);
            console.log('PDF Text Length:', data.text.length);
            console.log('PDF Text Preview:', data.text.substring(0, 100));
        } else {
            console.error('Expected pdf-parse to be a function but got:', typeof pdf);
            console.log('Keys:', Object.keys(pdf));
        }
    } catch (e) {
        console.error('Error:', e);
    }
}

test();
