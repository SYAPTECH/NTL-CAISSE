// Vérification identité visuelle (§18) dans un PDF : logo + slogan + libellé.
const fs = require('fs');
const zlib = require('zlib');

function verify(file) {
  const raw = fs.readFileSync(file).toString('latin1');
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m, found = { slogan: false, logo: raw.includes('DCTDecode') || raw.includes('/Image'), method: false };
  while ((m = re.exec(raw))) {
    try {
      const d = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
      if (d.includes('TJ')) {
        const hexes = d.match(/<([0-9a-fA-F]{2,})>/g) || [];
        const decoded = hexes.map(h => {
          try {
            const b = Buffer.from(h.slice(1, -1), 'hex');
            let s = b.toString('latin1');
            if (b.length % 2 === 0 && s.includes('\x00')) s = b.toString('utf16le');
            return s;
          } catch (e) { return ''; }
        }).join('');
        if (decoded.includes('partenaire de confiance')) found.slogan = true;
        if (decoded.includes('Méthode de versement')) found.method = true;
      }
    } catch (e) {}
  }
  console.log(file + ' : logo=' + (found.logo ? 'OK' : 'ABSENT') +
    ' | slogan=' + (found.slogan ? 'OK' : 'ABSENT') +
    ' | libellé=' + (found.method ? 'OK' : 'ABSENT'));
}

verify('/tmp/charges.pdf');
