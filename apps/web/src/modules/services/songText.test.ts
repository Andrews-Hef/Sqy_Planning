import { describe, expect, it } from 'vitest'
import { headingsWithLanguage, lyricsFileName, parseHeading, parseLyrics, sectionLabel, similarTitles, songToText } from './songText'

// All lyrics below are invented for the tests.

describe('parseHeading', () => {
  it('reconnaît les titres usuels, avec ou sans numéro, accents ou ponctuation', () => {
    expect(parseHeading('Refrain')).toEqual({ type: 'refrain' })
    expect(parseHeading('Couplet 2')).toEqual({ type: 'couplet', number: 2 })
    expect(parseHeading('  COUPLET 3 :')).toEqual({ type: 'couplet', number: 3 })
    expect(parseHeading('[Pont]')).toEqual({ type: 'pont' })
    expect(parseHeading('Pré-refrain')).toEqual({ type: 'pre-refrain' })
    expect(parseHeading('pre refrain')).toEqual({ type: 'pre-refrain' })
    expect(parseHeading('Chœur')).toEqual({ type: 'refrain' })
    expect(parseHeading('Intro')).toEqual({ type: 'intro' })
    expect(parseHeading('Fin.')).toEqual({ type: 'fin' })
  })

  it.each([
    ['Refrain (x2)', { type: 'refrain', repeat: 2 }],
    ['Refrain x2', { type: 'refrain', repeat: 2 }],
    ['Refrain ×2 :', { type: 'refrain', repeat: 2 }],
    ['REFRAIN (2x)', { type: 'refrain', repeat: 2 }],
    ['Refrain (2 fois)', { type: 'refrain', repeat: 2 }],
    ['Refrain [bis]', { type: 'refrain', repeat: 2 }],
    ['[Refrain (x2)]', { type: 'refrain', repeat: 2 }],
    ['[Chorus] (x2)', { type: 'refrain', repeat: 2 }],
    ['(Refrain)', { type: 'refrain' }],
    ['Couplet 1 (FR)', { type: 'couplet', number: 1 }],
    ['Couplet 2 (français) (x2) :', { type: 'couplet', number: 2, repeat: 2 }],
    ['Couplet 2 x3', { type: 'couplet', number: 2, repeat: 3 }],
    ['Pont (ter)', { type: 'pont', repeat: 3 }],
    ['Refrain (x1)', { type: 'refrain' }],
    ['[Verse 1]', { type: 'couplet', number: 1 }],
    ['Pré-refrain', { type: 'pre-refrain' }],
    ['Pre-Chorus 2 (EN)', { type: 'pre-refrain', number: 2 }],
    ['Bridge 2 :', { type: 'pont', number: 2 }],
  ])('« %s » est un titre, sans prendre une répétition pour un numéro', (line, expected) => {
    expect(parseHeading(line)).toEqual(expected)
  })

  it.each([
    'Alléluia (x2)',
    'Chantons bis',
    '(x2)',
    'x2',
    'bis',
    '(FR)',
    'Refrain : chantons encore',
    'Refrain (chantons encore)',
    'Refrain (tous ensemble)',
    'Refrain en',
    'Refrain de',
    'Pont de lumière (x2)',
    'Fin de la nuit',
    'Couplet 1 et refrain',
    'Refrain (x2) encore',
    '[Sol] Refrain',
  ])('« %s » reste du texte', (line) => {
    expect(parseHeading(line)).toBeNull()
  })

  it('laisse les lignes de paroles', () => {
    expect(parseHeading('Refrain de ma vie')).toBeNull()
    expect(parseHeading('Le pont sur la rivière')).toBeNull()
    expect(parseHeading('')).toBeNull()
  })
})

describe('parseLyrics', () => {
  it('découpe sur les lignes vides et reconnaît les titres', () => {
    const pasted = 'Couplet 1\nLe jour se lève\nSur la colline\n\n\nRefrain\nChantons, chantons\n\nCouplet 2\nLa nuit s’efface'
    expect(parseLyrics(pasted)).toEqual([
      { type: 'couplet', number: 1, text: 'Le jour se lève\nSur la colline' },
      { type: 'refrain', text: 'Chantons, chantons' },
      { type: 'couplet', number: 2, text: 'La nuit s’efface' },
    ])
  })

  it('met « autre » quand rien n’indique le type', () => {
    expect(parseLyrics('Première strophe\nsuite\n\nDeuxième bloc')).toEqual([
      { type: 'autre', text: 'Première strophe\nsuite' },
      { type: 'autre', text: 'Deuxième bloc' },
    ])
  })

  it('accepte un titre seul sur sa ligne puis une ligne vide, ou un titre sans ligne vide avant', () => {
    expect(parseLyrics('Refrain\n\nÔ joie profonde\nPont\nEncore une fois')).toEqual([
      { type: 'refrain', text: 'Ô joie profonde' },
      { type: 'pont', text: 'Encore une fois' },
    ])
  })

  it('répète le texte d’un refrain annoncé sans paroles', () => {
    expect(parseLyrics('Refrain\nLouange à toi\n\nCouplet\nUn autre jour\n\nRefrain')).toEqual([
      { type: 'refrain', text: 'Louange à toi' },
      { type: 'couplet', text: 'Un autre jour' },
      { type: 'refrain', text: 'Louange à toi' },
    ])
    expect(parseLyrics('Pont')).toEqual([{ type: 'pont', text: '' }])
  })

  it('dans un chant en deux langues, répète le texte annoncé par le même mot', () => {
    const song = 'Refrain\nLa colline répond\n\nChorus\nThe hill answers\n\nRefrain\n\nChorus'
    expect(parseLyrics(song).map((s) => s.text)).toEqual(['La colline répond', 'The hill answers', 'La colline répond', 'The hill answers'])
    // Another word for the same kind of section, when this one has no text yet.
    expect(parseLyrics('Chorus\nThe hill answers\n\nRefrain').map((s) => s.text)).toEqual(['The hill answers', 'The hill answers'])
  })

  it('garde chaque ligne de paroles, même répétée, et répète le refrain de la même langue', () => {
    const song = 'Refrain (FR) (x2)\nLa colline répond (x2)\nbis\n\nRefrain (EN)\nThe hill answers\n\nCouplet 1 (FR)\nRefrain : la suite\n\nRefrain (FR)'
    expect(parseLyrics(song)).toEqual([
      { type: 'refrain', repeat: 2, text: 'La colline répond (x2)\nbis' },
      { type: 'refrain', text: 'The hill answers' },
      { type: 'couplet', number: 1, text: 'Refrain : la suite' },
      { type: 'refrain', text: 'La colline répond (x2)\nbis' },
    ])
    expect(headingsWithLanguage(song)).toEqual(['Refrain (FR) (x2)', 'Refrain (EN)', 'Couplet 1 (FR)', 'Refrain (FR)'])
    expect(headingsWithLanguage('Refrain\nAlléluia (x2)\n\n[Pont 2]\nbis')).toEqual([])
  })

  it('« Refrain x2 » sans paroles reprend le refrain', () => {
    expect(parseLyrics('Refrain\nLouange à toi\n\nRefrain x2')).toEqual([
      { type: 'refrain', text: 'Louange à toi' },
      { type: 'refrain', repeat: 2, text: 'Louange à toi' },
    ])
  })

  it('un texte exporté puis relu garde ses répétitions', () => {
    const sections = [{ type: 'couplet' as const, number: 2, repeat: 3, text: 'Un autre jour' }, { type: 'refrain' as const, repeat: 2, text: 'Louange à toi' }]
    expect(songToText({ sections })).toContain('Couplet 2 (x3)\n')
    expect(parseLyrics(songToText({ sections }))).toEqual(sections)
  })

  it('gère les fins de ligne Windows, les accents et les espaces en fin de ligne', () => {
    expect(parseLyrics('Couplet 1\r\nÉlevé très haut   \r\n  ça et là, cœur ouvert\r\n\r\n\r\nFin\r\nAmen')).toEqual([
      { type: 'couplet', number: 1, text: 'Élevé très haut\n  ça et là, cœur ouvert' },
      { type: 'fin', text: 'Amen' },
    ])
  })

  it('renvoie une liste vide pour un collage vide', () => {
    expect(parseLyrics('  \n\n ')).toEqual([])
  })
})

describe('songToText', () => {
  it('écrit le nom de chaque section puis son texte, avec une ligne vide entre les sections', () => {
    const song = {
      sections: [
        { type: 'couplet' as const, number: 1, text: 'Ô matin léger\nÇà et là' },
        { type: 'refrain' as const, text: 'Noël, « joie » !\n' },
        { type: 'pre-refrain' as const, text: 'Déjà' },
      ],
    }
    expect(songToText(song)).toBe('Couplet 1\nÔ matin léger\nÇà et là\n\nRefrain\nNoël, « joie » !\n\nPré-refrain\nDéjà')
  })

  it('ignore les sections vides', () => {
    expect(songToText({ sections: [{ type: 'intro', text: '  ' }, { type: 'fin', text: 'Amen' }] })).toBe('Fin\nAmen')
  })

  it('exporte un chant migré (une section « autre ») sans perdre ses lignes vides internes', () => {
    const text = 'Couplet 1\nPremière ligne\n\n\nRefrain\nDeuxième ligne'
    expect(songToText({ sections: [{ type: 'autre', text }] })).toBe(`Autre\n${text}`)
  })

  it('renvoie un texte vide pour un ancien chant sans paroles', () => {
    expect(songToText({ sections: [] })).toBe('')
  })
})

describe('sectionLabel et lyricsFileName', () => {
  it('nomme les sections et les fichiers', () => {
    expect(sectionLabel({ type: 'couplet', number: 2 })).toBe('Couplet 2')
    expect(sectionLabel({ type: 'pre-refrain' })).toBe('Pré-refrain')
    expect(lyricsFileName('Grâce infinie !')).toBe('grâce-infinie.txt')
    expect(lyricsFileName(' ?? ')).toBe('chant.txt')
  })
})

describe('similarTitles', () => {
  const songs = [
    { id: '1', title: 'Grâce infinie' },
    { id: '2', title: 'Tu es fidèle' },
    { id: '3', title: 'Lumière du monde' },
  ]

  it('ignore les accents, les majuscules et la ponctuation', () => {
    expect(similarTitles('GRACE  infinie !', songs).map((s) => s.id)).toEqual(['1'])
    expect(similarTitles('tu es fidele', songs).map((s) => s.id)).toEqual(['2'])
  })

  it('signale un titre contenu dans un autre, à partir de 5 caractères', () => {
    expect(similarTitles('Lumière', songs).map((s) => s.id)).toEqual(['3'])
    expect(similarTitles('Grâce infinie (version courte)', songs).map((s) => s.id)).toEqual(['1'])
    expect(similarTitles('Tu', songs)).toEqual([])
  })

  it('ne signale pas le chant lui-même ni un titre vide', () => {
    expect(similarTitles('Grâce infinie', songs, '1')).toEqual([])
    expect(similarTitles('  ', songs)).toEqual([])
  })
})
