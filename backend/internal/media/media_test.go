package media

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"os/exec"
	"testing"
)

func TestConvertToAVIF(t *testing.T) {
	if _, err := exec.LookPath("vipsthumbnail"); err != nil {
		t.Skip("vipsthumbnail not installed in environment")
	}

	// Synthesize a sample 400x200 PNG barcode-like image
	img := image.NewRGBA(image.Rect(0, 0, 400, 200))
	for y := 0; y < 200; y++ {
		for x := 0; x < 400; x++ {
			if (x/8)%2 == 0 {
				img.Set(x, y, color.RGBA{0, 0, 0, 255})
			} else {
				img.Set(x, y, color.RGBA{255, 255, 255, 255})
			}
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}

	avif, err := ConvertToAVIF(context.Background(), buf.Bytes(), 60)
	if err != nil {
		t.Fatalf("ConvertToAVIF failed: %v", err)
	}
	if len(avif) < 32 {
		t.Fatalf("unexpectedly small avif output: %d bytes", len(avif))
	}
	if !bytes.Contains(avif[:32], []byte("avif")) {
		t.Fatalf("expected AVIF brand in ISO BMFF header")
	}
	t.Logf("PNG (%d bytes) -> AVIF (%d bytes)", buf.Len(), len(avif))
}
