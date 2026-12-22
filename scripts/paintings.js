/**
 * Pieces of paintings of the Museo del Prado, one part of the body each.
 * Written by tools/prepare_paintings.py: change them there.
 */
export const paintings = [
  {
    "id": "reni-san-sebastian-cabeza",
    "part": "cabeza",
    "title": "San Sebastián",
    "author": "Guido Reni",
    "year": "1617-1619",
    "src": "assets/paintings/reni-san-sebastian-cabeza.webp",
    "relief": "assets/paintings/reni-san-sebastian-cabeza-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Reni_(San_Sebastián).jpg",
    "aspect": 0.8174,
    "joints": [
      [
        "head",
        [
          0.5307,
          0.6971
        ],
        [
          0.4082,
          0.0036
        ]
      ]
    ],
    "eyes": [
      [
        0.353,
        0.24
      ],
      [
        0.0941,
        0.3645
      ]
    ],
    "nose": [
      0.2397,
      0.407
    ],
    "also": {
      "armR": [
        0.3,
        -1
      ],
      "foreR": [
        0.1,
        -1
      ],
      "handR": [
        0,
        -1
      ]
    },
    "erode": [
      0.6,
      -0.6
    ],
    "size": 1.05
  },
  {
    "id": "ribera-san-sebastian-cabeza",
    "part": "cabeza",
    "title": "San Sebastián",
    "author": "José de Ribera",
    "year": "1636",
    "src": "assets/paintings/ribera-san-sebastian-cabeza.webp",
    "relief": "assets/paintings/ribera-san-sebastian-cabeza-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Ribera-san_sebastian.jpg",
    "aspect": 0.7367,
    "joints": [
      [
        "head",
        [
          0.481,
          0.7584
        ],
        [
          0.7062,
          0.0039
        ]
      ]
    ],
    "eyes": [
      [
        0.3684,
        0.2173
      ],
      [
        0.7062,
        0.3499
      ]
    ],
    "nose": [
      0.4196,
      0.4536
    ],
    "also": {
      "armR": [
        0.3,
        -1
      ],
      "foreR": [
        0.1,
        -1
      ],
      "handR": [
        0,
        -1
      ]
    },
    "erode": [
      0.7,
      -0.5
    ],
    "size": 1.05
  },
  {
    "id": "murillo-san-juanito",
    "part": "cabeza",
    "title": "San Juan Bautista niño",
    "author": "Bartolomé Esteban Murillo",
    "year": "h. 1670",
    "src": "assets/paintings/murillo-san-juanito.webp",
    "relief": "assets/paintings/murillo-san-juanito-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Bartolomé_Esteban_Perez_Murillo_-_St_John_the_Baptist_as_a_Boy_-_WGA16373.jpg",
    "aspect": 0.8098,
    "joints": [
      [
        "head",
        [
          0.7011,
          0.6359
        ],
        [
          0.6174,
          -0.016
        ]
      ]
    ],
    "eyes": [
      [
        0.6732,
        0.3129
      ],
      [
        0.8573,
        0.3681
      ]
    ],
    "nose": [
      0.7918,
      0.3951
    ],
    "also": {
      "armR": [
        0.3,
        -1
      ],
      "foreR": [
        0.1,
        -1
      ],
      "handR": [
        0,
        -1
      ]
    },
    "erode": [
      -0.62,
      -0.62
    ],
    "size": 1.05
  },
  {
    "id": "ribera-san-sebastian-mano",
    "part": "mano",
    "title": "San Sebastián",
    "author": "José de Ribera",
    "year": "1636",
    "src": "assets/paintings/ribera-san-sebastian-mano.webp",
    "relief": "assets/paintings/ribera-san-sebastian-mano-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Ribera-san_sebastian.jpg",
    "aspect": 1.5047,
    "joints": [
      [
        "fore",
        [
          0.0397,
          0.8293
        ],
        [
          0.5963,
          0.0961
        ]
      ],
      [
        "hand",
        [
          0.5963,
          0.0961
        ],
        [
          0.9554,
          0.3069
        ]
      ]
    ],
    "body": "right",
    "also": {
      "arm*": [
        -0.55,
        0.45
      ]
    },
    "erode": [
      -0.75,
      -0.55
    ],
    "size": 1.0,
    "anchor": [
      0.27,
      0.25
    ],
    "fray": 0.2
  },
  {
    "id": "reni-san-sebastian-torso",
    "part": "torso",
    "title": "San Sebastián",
    "author": "Guido Reni",
    "year": "1617-1619",
    "src": "assets/paintings/reni-san-sebastian-torso.webp",
    "relief": "assets/paintings/reni-san-sebastian-torso-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Reni_(San_Sebastián).jpg",
    "aspect": 0.9195,
    "joints": [
      [
        "torso",
        [
          0.4787,
          0.9706
        ],
        [
          0.715,
          0.1671
        ]
      ]
    ],
    "erode": [
      -0.35,
      -0.8
    ],
    "size": 1.0,
    "anchor": [
      0.22,
      0.2
    ]
  },
  {
    "id": "ribera-san-sebastian-brazo",
    "part": "brazo",
    "title": "San Sebastián",
    "author": "José de Ribera",
    "year": "1636",
    "src": "assets/paintings/ribera-san-sebastian-brazo.webp",
    "relief": "assets/paintings/ribera-san-sebastian-brazo-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Ribera-san_sebastian.jpg",
    "aspect": 0.6345,
    "joints": [
      [
        "arm",
        [
          0.8313,
          0.7211
        ],
        [
          0.0519,
          0.4369
        ]
      ],
      [
        "fore",
        [
          0.0519,
          0.4369
        ],
        [
          0.6967,
          0.0495
        ]
      ]
    ],
    "body": "right",
    "also": {
      "hand*": [
        1,
        -0.1
      ]
    },
    "erode": [
      0.6,
      -0.7
    ],
    "size": 1.0,
    "anchor": [
      0.1,
      0.38
    ]
  },
  {
    "id": "murillo-san-juanito-pierna",
    "part": "pierna",
    "title": "San Juan Bautista niño",
    "author": "Bartolomé Esteban Murillo",
    "year": "h. 1670",
    "src": "assets/paintings/murillo-san-juanito-pierna.webp",
    "relief": "assets/paintings/murillo-san-juanito-pierna-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Bartolomé_Esteban_Perez_Murillo_-_St_John_the_Baptist_as_a_Boy_-_WGA16373.jpg",
    "aspect": 0.2573,
    "joints": [
      [
        "shin",
        [
          0.5142,
          0.1218
        ],
        [
          0.7014,
          0.7817
        ]
      ]
    ],
    "erode": [
      0.2,
      0.7
    ],
    "size": 1.0,
    "anchor": [
      0.1,
      0.1
    ]
  },
  {
    "id": "murillo-san-juanito-pie",
    "part": "pie",
    "title": "San Juan Bautista niño",
    "author": "Bartolomé Esteban Murillo",
    "year": "h. 1670",
    "src": "assets/paintings/murillo-san-juanito-pie.webp",
    "relief": "assets/paintings/murillo-san-juanito-pie-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Bartolomé_Esteban_Perez_Murillo_-_St_John_the_Baptist_as_a_Boy_-_WGA16373.jpg",
    "aspect": 1.2415,
    "joints": [
      [
        "foot",
        [
          0.3815,
          0.6579
        ],
        [
          0.9301,
          0.7926
        ]
      ]
    ],
    "also": {
      "shin*": [
        -0.35,
        -1
      ]
    },
    "erode": [
      0.0,
      0.75
    ],
    "size": 1.0,
    "anchor": [
      0.4,
      -0.2
    ],
    "fray": 0.36
  },
  {
    "id": "greco-caballero-mano",
    "part": "mano",
    "title": "El caballero de la mano en el pecho",
    "author": "El Greco",
    "year": "h. 1580",
    "src": "assets/paintings/greco-caballero-mano.webp",
    "relief": "assets/paintings/greco-caballero-mano-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:El_caballero_de_la_mano_en_el_pecho,_by_El_Greco,_from_Prado_in_Google_Earth.jpg",
    "aspect": 1.3601,
    "joints": [
      [
        "hand",
        [
          0.1647,
          0.5647
        ],
        [
          0.9956,
          0.3432
        ]
      ]
    ],
    "body": "right",
    "also": {
      "arm*": [
        -0.4,
        -1
      ],
      "fore*": [
        1,
        0.35
      ]
    },
    "erode": [
      -0.75,
      -0.2
    ],
    "size": 1.0,
    "anchor": [
      0.38,
      0.12
    ],
    "fray": 0.2
  },
  {
    "id": "reni-cleopatra-mano",
    "part": "mano",
    "title": "Cleopatra",
    "author": "Guido Reni",
    "year": "h. 1640",
    "src": "assets/paintings/reni-cleopatra-mano.webp",
    "relief": "assets/paintings/reni-cleopatra-mano-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Cleopatra_(Reni,_Prado).jpg",
    "aspect": 2.0191,
    "joints": [
      [
        "hand",
        [
          0.122,
          0.3825
        ],
        [
          0.993,
          0.452
        ]
      ]
    ],
    "body": "right",
    "also": {
      "arm*": [
        -0.4,
        -1
      ],
      "fore*": [
        1,
        0.1
      ]
    },
    "erode": [
      -0.8,
      0.1
    ],
    "size": 1.0,
    "anchor": [
      0.36,
      0.05
    ],
    "fray": 0.2
  },
  {
    "id": "reni-cleopatra-mano-cesta",
    "part": "mano",
    "title": "Cleopatra",
    "author": "Guido Reni",
    "year": "h. 1640",
    "src": "assets/paintings/reni-cleopatra-mano-cesta.webp",
    "relief": "assets/paintings/reni-cleopatra-mano-cesta-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Cleopatra_(Reni,_Prado).jpg",
    "aspect": 2.1068,
    "joints": [
      [
        "hand",
        [
          0.1618,
          0.4644
        ],
        [
          0.9913,
          0.3242
        ]
      ]
    ],
    "body": "left",
    "also": {
      "arm*": [
        0.4,
        -1
      ],
      "fore*": [
        1,
        0.35
      ]
    },
    "erode": [
      -0.75,
      -0.3
    ],
    "size": 1.0,
    "anchor": [
      0.36,
      0.2
    ],
    "fray": 0.2
  },
  {
    "id": "reni-san-sebastian-pierna",
    "part": "pierna",
    "title": "San Sebastián",
    "author": "Guido Reni",
    "year": "1617-1619",
    "src": "assets/paintings/reni-san-sebastian-pierna.webp",
    "relief": "assets/paintings/reni-san-sebastian-pierna-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Reni_(San_Sebastián).jpg",
    "aspect": 0.7821,
    "joints": [
      [
        "thigh",
        [
          0.1765,
          0.2351
        ],
        [
          0.8765,
          0.5091
        ]
      ]
    ],
    "also": {
      "shin*": [
        -0.5,
        -1
      ]
    },
    "erode": [
      -0.65,
      -0.4
    ],
    "size": 1.0,
    "anchor": [
      0.3,
      0.15
    ]
  },
  {
    "id": "ribera-san-sebastian-torso",
    "part": "torso",
    "title": "San Sebastián",
    "author": "José de Ribera",
    "year": "1636",
    "src": "assets/paintings/ribera-san-sebastian-torso.webp",
    "relief": "assets/paintings/ribera-san-sebastian-torso-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Ribera-san_sebastian.jpg",
    "aspect": 0.7471,
    "joints": [
      [
        "torso",
        [
          0.2696,
          0.987
        ],
        [
          0.4083,
          0.091
        ]
      ]
    ],
    "erode": [
      0.3,
      -0.75
    ],
    "size": 1.0,
    "anchor": [
      0.2,
      0.15
    ]
  },
  {
    "id": "ribera-san-sebastian-brazo-atado",
    "part": "brazo",
    "title": "San Sebastián",
    "author": "José de Ribera",
    "year": "1636",
    "src": "assets/paintings/ribera-san-sebastian-brazo-atado.webp",
    "relief": "assets/paintings/ribera-san-sebastian-brazo-atado-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Ribera-san_sebastian.jpg",
    "aspect": 0.4275,
    "joints": [
      [
        "arm",
        [
          0.1952,
          0.0996
        ],
        [
          0.5735,
          0.5144
        ]
      ],
      [
        "fore",
        [
          0.5735,
          0.5144
        ],
        [
          0.7151,
          0.8786
        ]
      ]
    ],
    "body": "left",
    "also": {
      "hand*": [
        0.1,
        -1
      ]
    },
    "erode": [
      -0.1,
      -0.7
    ],
    "size": 1.0,
    "anchor": [
      -0.02,
      0.12
    ]
  },
  {
    "id": "murillo-san-juanito-brazo",
    "part": "brazo",
    "title": "San Juan Bautista niño",
    "author": "Bartolomé Esteban Murillo",
    "year": "h. 1670",
    "src": "assets/paintings/murillo-san-juanito-brazo.webp",
    "relief": "assets/paintings/murillo-san-juanito-brazo-z.webp",
    "source": "https://commons.wikimedia.org/wiki/File:Bartolomé_Esteban_Perez_Murillo_-_St_John_the_Baptist_as_a_Boy_-_WGA16373.jpg",
    "aspect": 1.042,
    "joints": [
      [
        "arm",
        [
          0.2302,
          0.1489
        ],
        [
          0.0984,
          0.8572
        ]
      ],
      [
        "fore",
        [
          0.0984,
          0.8572
        ],
        [
          0.6487,
          0.5583
        ]
      ]
    ],
    "body": "right",
    "also": {
      "hand*": [
        1,
        0.35
      ]
    },
    "erode": [
      0.5,
      0.5
    ],
    "size": 1.0,
    "anchor": [
      0.1,
      -0.2
    ],
    "fray": 0.4
  }
];
