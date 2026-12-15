// Punkt 384: egen tolkning av blu-ray.com-sider (undertittel, faktaboks, handling, ekstramateriale, omslag)
import { describe, expect, it } from 'vitest'
import { parseBluray } from '../src/felles/butikk'

const ID = '297991'
const side = `<html><head><meta property="og:title" content="Mulholland Drive 4K Blu-ray (DigiPack)"></head><body>
<div>Home</div><div>Blu-ray movies</div>
<h1>Mulholland Drive 4K Blu-ray</h1>
<span>DigiPack / 4K Ultra HD + Blu-ray</span><br>
<a>Criterion</a><br>| 2001<br>| 147 min<br>| Rated R | <a>Nov 16, 2021</a><br>
<div>Large:</div><a>Front</a><a>Back</a>
<img src="https://images.static-bluray.com/movies/covers/${ID}_front.jpg"><img src="https://images.static-bluray.com/movies/covers/${ID}_back.jpg">
<h3>Video</h3><div>Codec: HEVC / H.265 (77.90 Mbps)</div><div>HDR: Dolby Vision, HDR10</div>
<h3>Audio</h3><div>English: DTS-HD Master Audio 5.1 (48kHz, 24-bit)</div><div>English: DTS-HD Master Audio 5.1 (48kHz, 24-bit) ( less</div><div>)</div>
<h3>Subtitles</h3><div>English SDH</div><div>English SDH ( less</div><div>)</div>
<h3>Discs</h3><div>4K Ultra HD</div><div>Two-disc set (1 BD-100, 1 BD-50)</div>
<h3>Packaging</h3><div>Slipbox</div><div>Booklet</div>
<h3>Playback</h3><div>4K Blu-ray: Region free</div><div>2K Blu-ray: Region A (locked)</div>
<h3>Price</h3><div>List price: $49.95</div>
<div>Forum</div><h3>Mulholland Drive 4K</h3><div>(2001)</div>
<div>Mulholland Drive 4K Blu-ray truly is a masterpiece with perfect scores all around</div>
<div>A bright-eyed young actress travels to Hollywood, only to be ensnared in a dark conspiracy.</div>
<div>For more about Mulholland Drive 4K, see Mulholland Drive 4K Blu-ray Review</div>
<h3>Mulholland Drive 4K Blu-ray, Special Features and Extras</h3></a>
<div id="movie_review_supplements_image"><noscript><img src="x.jpg"></noscript><script>var a = 1;</script></div><br>
<i><b><U>4K BLU-RAY DISC</I></U></B>
<ul><li><i><b>Bonus Features</b></i> - all bonus features are placed on the Blu-ray disc.</li></ul>
<i><b><U>BLU-RAY DISC</I></U></B>
<ul><li><i><b>Trailer</b></i> - original trailer for <i>Mulholland Drive</i>. In English,
not subtitled. (2 min, 1080p). </li></ul>
<ul><li><i><b>Interviews</b></i> - <br><br>1. <i>David Lynch</i> - new interview.<br><br>2. <i>Angelo Badalamenti</i> - new interview.</li></ul>
</div><div id="movie_review_overall"><h3>Mulholland Drive 4K Blu-ray, Overall Score and Recommendation</h3></div>
</body></html>`

describe('blu-ray.com (punkt 384)', () => {
	it('gir ryddige felt i stedet for hele siden', () => {
		const p = parseBluray(side, ID)
		expect(p.label).toBe('Criterion')
		expect(p.format).toBe('4K UHD|Blu-ray')
		expect(p.edition).toBe('DigiPack (4K UHD + Blu-ray)')
		expect(p.info.years).toBe('2001')
		expect(p.info.cert).toBe('R')
		expect(p.info.released).toBe('2021-11-16')
		expect(p.info.discs).toBe('2')
		expect(p.info.region).toBe('4K: free, 2K: A')
		expect(p.info.specs).toBe(
			'Bilde: Codec: HEVC / H.265 (77.90 Mbps); HDR: Dolby Vision, HDR10\nLyd: English: DTS-HD Master Audio 5.1 (48kHz, 24-bit)\nUndertekster: English SDH\nEmballasje: Slipbox, Booklet',
		)
		expect(p.info.description).toBe('A bright-eyed young actress travels to Hollywood, only to be ensnared in a dark conspiracy.')
		expect(p.info.extras).toBe(
			'4K BLU-RAY DISC\nBonus Features - all bonus features are placed on the Blu-ray disc.\nBLU-RAY DISC\nTrailer - original trailer for Mulholland Drive. In English, not subtitled. (2 min, 1080p).\nInterviews:\n  1. David Lynch - new interview.\n  2. Angelo Badalamenti - new interview.',
		)
		expect(p.images).toEqual([`https://images.static-bluray.com/movies/covers/${ID}_front.jpg`, `https://images.static-bluray.com/movies/covers/${ID}_back.jpg`])
	})
})

describe('årstall fra butikker (punkt 390)', () => {
	it('flere år blir et spenn', async () => {
		const { parsePage, pageLines } = await import('../src/felles/butikk')
		const info = parsePage(pageLines('<p>Year of Production</p><p>1989 1990 1991 1994</p>'), '')
		expect(info.years).toBe('1989–1994')
	})
})
