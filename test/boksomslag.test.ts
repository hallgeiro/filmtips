import { describe, expect, it } from 'vitest'
import { lesBoksTittel, velgBoksomslag } from '../src/felles/boksomslag'
import type { BoksKandidat } from '../src/felles/boksomslag'

// Omslag på DVDBeavers bokslister (punkt 607): ekte tilfeller fra D1 2027-01-01
const k = (edition_id: number, hits: number, n: number, edition: string | null, label: string | null, format: string): BoksKandidat => ({
	list_id: 1,
	edition_id,
	hits,
	n,
	edition,
	label,
	format,
})

describe('velgBoksomslag', () => {
	it('leser navn, label og format fra listetittelen', () => {
		expect(lesBoksTittel('DVDBeaver 2011: 3. The Complete Jean Vigo (Criterion, Blu-ray)')).toEqual({ navn: 'The Complete Jean Vigo', label: 'Criterion', format: 'Blu-ray' })
		expect(lesBoksTittel('DVDBeaver 2025: 2. 007: The Sean Connery 6-Film Collection')).toEqual({ navn: '007: The Sean Connery 6-Film Collection', label: null, format: null })
	})
	it('velger boksen med samme navn og label, ikke en annen samling med de samme filmene', () => {
		const t = 'DVDBeaver 2018: 5. Five Tall Tales: Budd Boetticher & Randolph Scott at Columbia, 1957–1960 (Indicator)'
		const ks = [k(3877, 5, 5, 'Randolph Scott Collection', null, 'Blu-ray'), k(3909, 5, 5, 'The Ranown Westerns: Five Films Directed by Budd Boetticher', 'Criterion', '4K UHD'), k(3918, 5, 5, 'Randolph Scott Collection', null, 'Blu-ray'), k(3973, 5, 5, 'Five Tall Tales', 'Powerhouse Films', 'Blu-ray')]
		expect(velgBoksomslag(t, ks)).toBe(3973)
		expect(velgBoksomslag('DVDBeaver 2008: 2. The Films of Budd Boetticher (Sony, DVD)', ks)).toBeNull()
	})
	it('gir ikke omslag fra en annen label eller et annet format', () => {
		expect(velgBoksomslag('DVDBeaver 2018: 3. Dietrich & von Sternberg in Hollywood (Criterion)', [k(3962, 6, 6, 'Marlene Dietrich * Josef Von Sternberg At Paramount 1930-1935', 'Powerhouse Films', 'Blu-ray')])).toBeNull()
		expect(velgBoksomslag('DVDBeaver 2008: 1. The Godfather: The Coppola Restoration (Paramount, Blu-ray)', [k(3937, 3, 3, 'The Godfather Trilogy', null, '4K UHD')])).toBeNull()
		expect(velgBoksomslag('DVDBeaver 2017: 39. The Éric Rohmer Collection (Arrow Academy)', [k(3906, 6, 10, 'Eric Rohmer Comedies and Proverbs', 'Kino Lorber', 'Blu-ray')])).toBeNull()
		expect(velgBoksomslag('DVDBeaver 2012: 6. Universal Classic Monsters: The Essential Collection (Universal)', [k(3926, 4, 8, 'Universal Classic Monsters: Icons of Horror Collection', null, '4K UHD')])).toBeNull()
		expect(velgBoksomslag('DVDBeaver 2021: 4. Columbia Noir #2–#4 (Indicator)', [k(3858, 6, 18, 'Columbia Noir #3', 'Powerhouse Films', 'Blu-ray')])).toBeNull()
	})
	it('godtar riktig boks også uten label på utgaven, og Masters of Cinema = Eureka', () => {
		expect(velgBoksomslag("DVDBeaver 2018: 1. Ingmar Bergman's Cinema (Criterion)", [k(3967, 17, 17, "Ingmar Bergman's Cinema", null, 'Blu-ray')])).toBe(3967)
		expect(velgBoksomslag('DVDBeaver 2025: 2. 007: The Sean Connery 6-Film Collection', [k(3896, 6, 6, 'Sean Connery 6-film Collection', null, '4K UHD')])).toBe(3896)
		expect(velgBoksomslag('DVDBeaver 2017: 7. Buster Keaton: 3 Films (Masters of Cinema)', [k(4400, 3, 3, 'Buster Keaton: 3 Films', 'Eureka Entertainment', 'Blu-ray')])).toBe(4400)
		expect(velgBoksomslag('DVDBeaver 2018: 4. Sam Fuller at Columbia 1937–1961 (Indicator)', [k(3933, 1, 7, 'Noir Archive 9-Film Collection: Volume 3, 1957-1960', null, 'Blu-ray'), k(3954, 7, 7, 'Samuel Fuller At Columbia 1937 - 1961', 'Powerhouse Films', 'Blu-ray')])).toBe(3954)
		expect(velgBoksomslag('DVDBeaver 2025: 5. Radical Japan: Cinema and State (Radiance)', [k(38, 7, 9, 'Radical Japan: Cinema and State - Nine Films by Nagisa Oshima', 'Radiance Films', 'Blu-ray')])).toBe(38)
	})
})
