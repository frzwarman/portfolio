# enc.sh master.mp4 outbase poster_seconds
set -e
ffmpeg -v error -y -i "$1" -c:v libx264 -crf 24 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart -an "$2.h264.mp4"
ffmpeg -v error -y -i "$1" -c:v libsvtav1 -crf 40 -preset 6 -pix_fmt yuv420p -movflags +faststart -an "$2.av1.mp4"
ffmpeg -v error -y -ss "$3" -i "$1" -frames:v 1 -q:v 3 "$2.jpg"
ls -l "$2".*
