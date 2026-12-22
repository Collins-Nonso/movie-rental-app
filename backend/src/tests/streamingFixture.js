// Synthetic MP4 box fixture for structural storage tests only; not a playable movie.
function box(type,...parts){
  const body=Buffer.concat(parts),head=Buffer.alloc(8);
  head.writeUInt32BE(body.length+8);head.write(type,4,'ascii');
  return Buffer.concat([head,body]);
}
function mp4Fixture(){
  const mvhd=Buffer.alloc(20);mvhd.writeUInt32BE(1000,12);mvhd.writeUInt32BE(120000,16);
  const hdlr=Buffer.alloc(12);hdlr.write('vide',8);
  return Buffer.concat([box('ftyp',Buffer.from('isom0000')),box('moov',box('mvhd',mvhd),box('trak',box('mdia',box('hdlr',hdlr)))),box('mdat',Buffer.from('test-fixture'))]);
}
module.exports={mp4Fixture};
