package importer

import (
	"crypto/des"
	"crypto/md5"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"strings"
)

// FinalShell saves a connection password as base64(8-byte header || DES-ECB
// ciphertext). The DES key is not a constant: FinalShell derives it from the
// header through java.util.Random and MD5, so the header travels with every
// blob. Ported from the reference decryptor in docs/finalshell_decrypt.py.
const (
	finalShellRandMask48     = 1<<48 - 1
	finalShellRandMultiplier = 0x5DEECE66D
	finalShellRandAddend     = 0xB
	// finalShellKeyDividend is the fixed 64-bit constant FinalShell divides by
	// the first random bound to seed the key schedule.
	finalShellKeyDividend = 3680984568597093857
)

// finalShellPRNG mirrors java.util.Random's 48-bit LCG. Only the pieces the
// key schedule uses are implemented.
type finalShellPRNG struct {
	state uint64
}

func newFinalShellPRNG(seed int64) *finalShellPRNG {
	return &finalShellPRNG{state: (uint64(seed) ^ finalShellRandMultiplier) & finalShellRandMask48}
}

// next returns the high `bits` bits of the state. Go's unsigned wrap keeps the
// low 64 bits of the product, and masking to 48 bits makes that identical to
// Java's unbounded multiply-then-mask.
func (r *finalShellPRNG) next(bits uint) int64 {
	r.state = (r.state*finalShellRandMultiplier + finalShellRandAddend) & finalShellRandMask48
	v := int64(r.state >> (48 - bits))
	if bits == 32 && v >= 1<<31 {
		v -= 1 << 32
	}
	return v
}

// nextInt mirrors java.util.Random.nextInt(bound), rejection sampling
// included, so derived keys match Java's bit for bit.
func (r *finalShellPRNG) nextInt(bound int32) int32 {
	if bound <= 0 {
		return 0
	}
	if bound&(-bound) == bound {
		return int32((int64(bound) * r.next(31)) >> 31)
	}
	for {
		bits := r.next(31)
		value := bits % int64(bound)
		// Java evaluates this test in int32, where an overflowing sum wraps
		// negative and forces a redraw; mirror that to keep keys identical.
		if int32(bits)-int32(value)+(bound-1) >= 0 {
			return int32(value)
		}
	}
}

func (r *finalShellPRNG) nextLong() int64 {
	return (r.next(32) << 32) + r.next(32)
}

// finalShellKey derives the DES key from the blob header. Header bytes are
// read as signed like the reference implementation: byte 5 picks the divisor
// for the seed, byte 0 the number of warm-up draws, the rest feed the key
// material.
func finalShellKey(head []byte) ([]byte, error) {
	if len(head) != 8 {
		return nil, errors.New("FinalShell password header must be 8 bytes")
	}
	signed := [8]int64{}
	for i, b := range head {
		signed[i] = int64(int8(b))
	}
	divisor := newFinalShellPRNG(signed[5]).nextInt(127)
	if divisor == 0 {
		return nil, errors.New("FinalShell password header yields a zero divisor")
	}
	// Java integer division truncates toward zero, matching Go.
	random := newFinalShellPRNG(finalShellKeyDividend / int64(divisor))
	for i := int64(0); i < signed[0]; i++ {
		random.nextLong()
	}
	secondary := newFinalShellPRNG(random.nextLong())
	// Draw order matters: the secondary stream provides the 2nd and 5th slots,
	// the primary stream the 7th.
	second, fifth := secondary.nextLong(), secondary.nextLong()
	seventh := random.nextLong()
	longs := [8]int64{
		signed[4], second, signed[7], signed[3],
		fifth, signed[1], seventh, signed[2],
	}
	var material [64]byte
	for i, v := range longs {
		binary.BigEndian.PutUint64(material[i*8:], uint64(v))
	}
	sum := md5.Sum(material[:])
	return sum[:], nil
}

// finalShellDecryptPassword decrypts one FinalShell "password" field. An empty
// field means no saved password and decrypts to "".
func finalShellDecryptPassword(encoded string) (string, error) {
	blob, err := decodeFinalShellBlob(encoded)
	if err != nil {
		return "", err
	}
	if len(blob) == 0 {
		return "", nil // no saved password
	}
	if len(blob) <= 8 {
		return "", errors.New("FinalShell password blob is too short")
	}
	key, err := finalShellKey(blob[:8])
	if err != nil {
		return "", err
	}
	block, err := des.NewCipher(key[:8])
	if err != nil {
		return "", err
	}
	body := blob[8:]
	if len(body)%block.BlockSize() != 0 {
		return "", errors.New("FinalShell password ciphertext is not a whole number of DES blocks")
	}
	plain := make([]byte, len(body))
	for offset := 0; offset < len(body); offset += block.BlockSize() {
		block.Decrypt(plain[offset:], body[offset:])
	}
	plain, err = pkcs7Unpad(plain, block.BlockSize())
	if err != nil {
		return "", err
	}
	return strings.ToValidUTF8(string(plain), "\uFFFD"), nil
}

// decodeFinalShellBlob accepts the padded standard base64 FinalShell writes,
// plus the unpadded variant some builds emit. Embedded whitespace is dropped.
func decodeFinalShellBlob(encoded string) ([]byte, error) {
	compact := strings.NewReplacer("\r", "", "\n", "", "\t", "", " ", "").Replace(encoded)
	if compact == "" {
		return nil, nil
	}
	if blob, err := base64.StdEncoding.DecodeString(compact); err == nil {
		return blob, nil
	}
	return base64.RawStdEncoding.DecodeString(compact)
}
