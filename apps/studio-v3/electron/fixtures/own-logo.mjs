import { crc32, deflateSync } from 'node:zlib';

const chunkOf = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));

  return Buffer.concat([length, body, sum]);
};

/** The bytes of a PNG in one colour. */
export const pngOf = ({ width, height, rgb = [138, 90, 43] }) => {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const row = Buffer.concat([Buffer.alloc(1), ...Array.from({ length: width }, () => Buffer.from(rgb))]);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunkOf('IHDR', head),
    chunkOf('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunkOf('IEND', Buffer.alloc(0)),
  ]);
};

/** A logo file that tries to run scripts and to load from outside in every way an SVG can. */
export const HOSTILE_SVG = `<?xml version="1.0"?>
<?xml-stylesheet href="https://outside.invalid/a.css"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "https://outside.invalid/svg11.dtd" [<!ENTITY ns "http://www.w3.org/2000/svg"><!ENTITY far "https://outside.invalid/b.svg">]>
<svg xmlns="&ns;" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:l="http://www.w3.org/1999/xlink" xmlns:s="http://www.w3.org/2000/svg" viewBox="0 0 200 60" onload="window.ownLogoRan = 1">
<style><![CDATA[@import "https://outside.invalid/c.css"; @\\69mport 'https://outside.invalid/d.css';
.a { fill: url(#g); } .b { fill: u\\72l(https://outside.invalid/e.svg#x); background: image-set("https://outside.invalid/f.png" 1x) } .c { stroke: #0b5cad }]]></style>
<script>window.ownLogoRan = 2</script><s:script>window.ownLogoRan = 3</s:script><script href="https://outside.invalid/g.js"/>
<defs><linearGradient id="g"><stop stop-color="#0b5cad"/><stop offset="1" stop-color="#12b3a6"/></linearGradient></defs>
<rect class="a" width="200" height="60" rx="30" onclick="window.ownLogoRan = 4"/>
<image href="https://outside.invalid/h.png" width="9" height="9"/><image xlink:href="&far;" width="9" height="9"/><image l:href="https://outside.invalid/i.png" width="9" height="9"/>
<use href="https://outside.invalid/j.svg#x"/><circle class="c" cx="32" cy="30" r="14" fill="#fff" style="filter: url('https://outside.invalid/k.svg#x')" mask="url(https://outside.invalid/l.svg#x)"/>
<a href="javascript:window.ownLogoRan = 5"><path d="M60 20h80v20H60z" fill="#fff"/><animate attributeName="href" values="javascript:window.ownLogoRan = 6"/></a>
<animate attributeName="opacity" to="1" dur="1s" onbegin="window.ownLogoRan = 7"/>
<foreignObject width="9" height="9"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://outside.invalid/m.html"/></foreignObject>
</svg>`;

/** What `HOSTILE_SVG` draws, and so has to stay. */
export const KEPT_IN_HOSTILE_SVG = [
  '.a { fill: url("#g"); }',
  '.c { stroke: #0b5cad }',
  '<linearGradient id="g">',
  '<stop offset="1" stop-color="#12b3a6"/>',
  'class="a"',
  'd="M60 20h80v20H60z"',
];
