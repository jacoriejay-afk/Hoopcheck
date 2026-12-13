import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
const platform = process.argv[2];
assert.ok(["ios", "android"].includes(platform));
const ui = await readFile("components/AlternateIcons.tsx", "utf8");
const options = [...ui.matchAll(/name: "([A-Za-z]+)", label: "[^"]+", plate: "(#[A-Fa-f0-9]+)", dark: (true|false)/g)].slice(1);
assert.equal(options.length, 14);
const rgb = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
async function checkFlat(file,size,hex) {
  const info = await sharp(file).metadata();
  assert.equal(info.width,size,file);
  assert.equal(info.height,size,file);
  assert.equal(info.hasAlpha,false,file);
  const {data,info:raw} = await sharp(file).raw().toBuffer({resolveWithObject:true});
  const expected = rgb(hex);
  assert.deepEqual([...data.slice(0,3)],expected,file);
  assert.deepEqual([...data.slice((size*size-1)*raw.channels,(size*size-1)*raw.channels+3)],expected,file);
  assert.ok(data.some((byte,i) => byte !== expected[i%raw.channels]), "missing artwork: "+file);
}
if (platform === "ios") {
  const roots = await readdir("ios",{withFileTypes:true});
  const app = roots.find(r=>r.isDirectory() && r.name === "HoopCheck");
  assert.ok(app);
  for (const [,name,hex] of options) {
    const dir = path.join("ios",app.name,"Images.xcassets",name+".appiconset");
    await checkFlat(path.join(dir,"Icon.png"),1024,hex);
    const catalog = JSON.parse(await readFile(path.join(dir,"Contents.json"),"utf8"));
    assert.equal(catalog.images[0].filename,"Icon.png");
  }
} else {
  const root = "android/app/src/main/res";
  const manifest = await readFile("android/app/src/main/AndroidManifest.xml","utf8");
  for (const [,name,hex] of options) {
    const id = "hoopcheck_icon_"+name.toLowerCase();
    assert.ok(manifest.includes(".HoopcheckIcon"+name));
    assert.ok(manifest.includes("@mipmap/"+id));
    await checkFlat(path.join(root,"mipmap-xxxhdpi",id+".png"),192,hex);
    const fg = await sharp(path.join(root,"drawable-nodpi",id+"_foreground.png")).metadata();
    assert.equal(fg.width,432);assert.equal(fg.height,432);assert.equal(fg.hasAlpha,true);
    const xml = await readFile(path.join(root,"mipmap-anydpi-v26",id+".xml"),"utf8");
    assert.ok(xml.includes("@drawable/"+id+"_foreground") && xml.includes(hex));
  }
  assert.ok(manifest.includes(".HoopcheckIconClassic"));
  const aliases = [...manifest.matchAll(/<activity-alias\b[^>]*>/g)].map(m=>m[0]).filter(tag=>tag.includes(".HoopcheckIcon"));
  assert.equal(aliases.length,15);
  const enabled = aliases.filter(tag=>tag.includes('android:enabled="true"'));
  assert.equal(enabled.length,1);
  assert.ok(enabled[0].includes(".HoopcheckIconClassic"));
}
console.log(platform + ": verified " + options.length + " generated alternate icon assets");
