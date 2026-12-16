#!/bin/bash
# Renders the pictures on the homepage: the room, the desk close up and the ledge. flat.cpp traces the light, dn.cpp removes the noise, mix.cpp develops
# the picture. Needs g++, ffmpeg (libaom) and cwebp. Takes about an hour and a half on eight cores and 3 GB of disk.
#
# Every light is kept in its own layer, so one render gives four pictures:
#   dusk   lamps off            globe  the globe lamp on        both  the desk lamp on as well
#   paint  the wall as if it were painted cream; the words on the wall are cut out of this one
#
# After moving anything in flat.cpp, run  ANCHORS=1 ./flat 2400 1244 1 -5.13 2.17 -0.95 x 3.6 0  for its position.
set -e
cd "$(dirname "$0")"; OUT="$PWD/../../images/room"; TMP="$(mktemp -d -p "${1:-$HOME}" room-XXXX)"
for f in flat dn mix; do g++ -Ofast -march=native -w -o "$TMP/$f" $f.cpp -lpthread; done
cd "$TMP"
./flat 2400 1244 196 -5.13 2.17 -0.95 wide.raw 3.6 0; ./dn wide.raw wide-clean.raw
./flat 1500 2078 144 -2.7 2.5 -0.8 tall.raw 7 0;      ./dn tall.raw tall-clean.raw

VIEW=desk  ./flat 2400 1002 196 -.36 1.21 .895 desk.raw 3.6 0;   ./dn desk.raw desk-clean.raw
VIEW=shelf ./flat 2100 940 144 -1.05 1.05 .68 ledge.raw 3.6 0;   ./dn ledge.raw ledge-clean.raw

develop() {   # crop, picture, then what mix takes: evening, desk lamp, globe lamp, exposure (paint: brightness, metres across)
  local to="$OUT/$1${2:+-$2}" from="$1-clean.raw"; shift 2
  ./mix "$from" e.ppm "$@"
  ffmpeg -v error -y -i e.ppm -vf scale=out_color_matrix=bt709:out_range=tv,format=yuv420p10le -color_primaries bt709 -color_trc iec61966-2-1 -colorspace bt709 -c:v libaom-av1 -still-picture 1 -crf 14 -b:v 0 -cpu-used 4 "$to.avif"
  ffmpeg -v error -y -i e.ppm -pix_fmt rgb24 e.png; cwebp -quiet -q 86 -m 6 -sharp_yuv e.png -o "$to.webp"
}
for crop in "wide 1 7.3" "tall 1.6 5.2"; do set -- $crop
  develop $1 dusk  $2 .03  .03  1
  develop $1 globe $2 .03  1.35 1
  develop $1 both  $2 1.35 1.35 1
  develop $1 paint $2 0    0    1 1.2 $3
done
develop desk  "" 1 1.35 1.35 1
develop ledge "" 1 1 0 1
echo "Done. The raw renders are in $TMP and can be deleted."
