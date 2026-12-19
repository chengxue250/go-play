/**
 * 24 Progressive Kids Go Levels across 5 Chapters (English Edition)
 * Chapter 1: Liberties & First Captures (5x5 & 7x7)
 * Chapter 2: Capture Tricks & Tactics (7x7)
 * Chapter 3: True Eyes, False Eyes & Making Life (7x7)
 * Chapter 4: Life & Death Foundations (7x7 & 9x9)
 * Chapter 5: Advanced Tsumego & Judgment Challenge (9x9)
 */

import { BLACK } from '../engine/goEngine.js';
import { getLang } from '../i18n/i18n.js';
import { CHAPTERS_ZH, LEVELS_ZH } from './levels_zh.js';

export const CHAPTERS = [
  {
    id: 'ch1',
    number: 1,
    title: 'Liberties & First Captures',
    subtitle: 'Learn how stones breathe and make your very first captures!',
    icon: '🌱',
    color: '#3EA86B',
  },
  {
    id: 'ch2',
    number: 2,
    title: 'Five Classic Capture Tricks',
    subtitle: 'Master Double Atari, Ladder, Door, Net, and Snapback!',
    icon: '⚡',
    color: '#F59E0B',
  },
  {
    id: 'ch3',
    number: 3,
    title: 'True Eyes, False Eyes & Living',
    subtitle: 'Spot real eyes vs. fake eyes, and build two eyes to live forever!',
    icon: '👀',
    color: '#3B82F6',
  },
  {
    id: 'ch4',
    number: 4,
    title: 'Life & Death Basics',
    subtitle: 'Your opponent’s vital point is yours! Judge Straight 3, Square 4, Bulky 5 & Crossed 5.',
    icon: '🎯',
    color: '#EC4899',
  },
  {
    id: 'ch5',
    number: 5,
    title: 'Advanced Tsumego & Judgment',
    subtitle: 'Judge life or death first, then prove it with Straight 4, Wedge, Shortage of Liberties & Corner Tesuji!',
    icon: '👑',
    color: '#8B5CF6',
  },
];

export const LEVELS = [
  // ================= CHAPTER 1: Liberties & First Captures =================
  {
    id: '1-1',
    chapterId: 'ch1',
    code: '1-1',
    title: 'Capture the Lonely Stone',
    tag: 'First Capture',
    difficulty: 1,
    size: 5,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: The white stone in the middle has only 1 liberty (breathing spot) left. Fill it to capture!',
    hint: 'Find the single empty intersection right below the white stone — that is its last breath!',
    lesson: 'In Go, stones breathe through empty intersections directly up, down, left, or right (called liberties). When a stone has 0 liberties left, you capture it off the board!',
    board: [
      '.....',
      '..B..',
      '.BWB.',
      '.....',
      '.....',
    ],
    tree: {
      defaultWrong: 'The white stone can still breathe! Look at the empty spot directly underneath it.',
      moves: {
        '2,3': {
          solved: true,
          feedback: 'Pop! White ran out of liberties — you captured your very first stone!',
        },
      },
    },
  },
  {
    id: '1-2',
    chapterId: 'ch1',
    code: '1-2',
    title: 'Trap on the Edge',
    tag: 'Edge Capture',
    difficulty: 1,
    size: 5,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: A stone on the edge only starts with 3 liberties. Two are already blocked — capture it!',
    hint: 'Look to the right of the white stone on the top edge — only 1 liberty remains!',
    lesson: 'A stone in the center has 4 liberties, on the edge only 3, and in a corner only 2. Stones near the edge are much easier to capture!',
    board: [
      '.BW..',
      '..B..',
      '.....',
      '.....',
      '.....',
    ],
    tree: {
      defaultWrong: 'Count the empty spots touching the white stone — there is only 1 left on the edge!',
      moves: {
        '3,0': {
          solved: true,
          feedback: 'Awesome! With nowhere to run on the edge, White is captured cleanly!',
        },
      },
    },
  },
  {
    id: '1-3',
    chapterId: 'ch1',
    code: '1-3',
    title: 'Double Corner Harvest',
    tag: 'Capture 2 Stones',
    difficulty: 1,
    size: 5,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: Two connected white stones in the corner share their liberties. Only 1 breath is left — capture both!',
    hint: 'Check directly beneath the top-left white stone for their last remaining liberty!',
    lesson: 'Connected stones of the same color form one team and share liberties. Fill their last shared liberty to capture the whole group at once!',
    board: [
      'WWB..',
      '.BB..',
      '.....',
      '.....',
      '.....',
    ],
    tree: {
      defaultWrong: 'Play right next to the top-left white stone to block their final shared liberty!',
      moves: {
        '0,1': {
          solved: true,
          feedback: 'Big harvest! You captured both corner white stones in one move!',
        },
      },
    },
  },
  {
    id: '1-4',
    chapterId: 'ch1',
    code: '1-4',
    title: 'Chase Toward the Edge',
    tag: '2-Move Capture',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: White has 2 liberties. Play "Atari" to chase White toward the edge — don’t let it escape into the open!',
    hint: 'White can move up or right. Block the right side so White is pushed onto the first line!',
    lesson: 'Golden capture tip: "Push enemy stones toward the edge!" Once pushed onto the 1st line, they run out of room to breathe.',
    board: [
      '.B.....',
      '.BW....',
      '..B....',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '2,0': 'Oops! If you block the top, White will escape to the wide-open right side! Try blocking the right first.',
      },
      defaultWrong: 'Pick the side of White that forces it toward the top edge!',
      moves: {
        '3,1': {
          feedback: 'Nice Atari! You pushed White toward the top edge!',
          reply: [2, 0],
          replyMessage: 'White tried to run onto the edge, but now both white stones have only 1 liberty left. Finish the capture!',
          next: {
            hint: 'White is stuck on the top edge — fill the single liberty to its right!',
            defaultWrong: 'Block the last liberty right beside the top white stone!',
            moves: {
              '3,0': {
                solved: true,
                feedback: 'Brilliant! You chased White to the edge and captured both stones!',
              },
            },
          },
        },
      },
    },
  },
  {
    id: '1-5',
    chapterId: 'ch1',
    code: '1-5',
    title: 'Counter-Capture Rescue',
    tag: 'Save Your Stone',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: Your black stone in the middle is down to 1 liberty! Rescue it by capturing the white stones first!',
    hint: 'Look closely! The two white stones on the left and your endangered black stone share the exact same key liberty!',
    lesson: 'When your own stone is in Atari (1 liberty), always check if you can capture an enemy group first — capturing gives your stone fresh breathing room!',
    board: [
      '.......',
      '..BW...',
      '.BW.W..',
      '.BWBW..',
      '..BW...',
      '.......',
      '.......',
    ],
    tree: {
      defaultWrong: 'Find the last liberty of the two white stones on the left — playing there captures them and saves Black!',
      moves: {
        '3,2': {
          solved: true,
          feedback: 'Heroic counter-capture! Taking those 2 white stones rescued your black stone instantly!',
        },
      },
    },
  },

  // ================= CHAPTER 2: Five Classic Capture Tricks =================
  {
    id: '2-1',
    chapterId: 'ch2',
    code: '2-1',
    title: 'Double Atari: Two Birds, One Stone',
    tag: 'Double Atari',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: Both white stones have 2 liberties. Find the one spot that puts BOTH white stones into Atari at the same time!',
    hint: 'Look for the empty intersection touching both white stones at once!',
    lesson: 'Putting two enemy groups into Atari with a single stone is called a "Double Atari." Your opponent can only save one — leaving the other for you!',
    board: [
      '.......',
      '..B....',
      '..W.B..',
      '..BWB..',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '1,2': 'Attacking only the upper stone lets White connect in the middle and save both!',
        '3,4': 'Attacking only the lower stone lets White connect in the middle and save both!',
      },
      defaultWrong: 'Find the spot that touches BOTH white stones at the same time!',
      moves: {
        '3,2': {
          feedback: 'Awesome Double Atari! Both white stones are down to 1 liberty!',
          reply: [1, 2],
          replyMessage: 'White scrambled to save the upper stone — now capture the lower one!',
          next: {
            hint: 'The lower white stone only has 1 liberty directly below it!',
            defaultWrong: 'Capture the lower white stone by filling its last liberty!',
            moves: {
              '3,4': {
                solved: true,
                feedback: 'Bullseye! Double Atari worked like magic!',
              },
            },
          },
        },
      },
    },
  },
  {
    id: '2-2',
    chapterId: 'ch2',
    code: '2-2',
    title: 'The Ladder Chase',
    tag: 'Ladder',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: Use consecutive Ataris to chase White up to the edge and capture the whole chain!',
    hint: 'Start from the right side so White cannot run out toward its helper stone on the right!',
    lesson: 'Chasing an enemy stone in zig-zag Ataris all the way to the edge is called a "Ladder." Always check ahead for enemy helper stones ("ladder breakers")!',
    board: [
      '...B...',
      '...B..W',
      '...BW..',
      '....B..',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '4,1': 'If you play above White, it escapes to the right toward its friendly stone!',
      },
      defaultWrong: 'Block the right side first to steer White upward toward the edge!',
      moves: {
        '5,2': {
          feedback: 'Great first Atari! White has no choice but to run upward!',
          reply: [4, 1],
          replyMessage: 'Watch out for that white helper stone on the right — keep blocking from the right!',
          next: {
            hint: 'Block on the right again so White cannot connect to its helper stone!',
            wrongMoves: {
              '4,0': 'If you block the top, White runs right and connects to its helper stone!',
            },
            defaultWrong: 'Keep chasing from the right to cut off the helper stone!',
            moves: {
              '5,1': {
                feedback: 'Super smart! You cut off the helper and forced White onto the 1st line!',
                reply: [4, 0],
                replyMessage: 'White hit the top edge with only 1 liberty left — capture all 3 stones!',
                next: {
                  hint: 'Fill the last liberty to the right of the top white stone!',
                  defaultWrong: 'Capture the whole white group on the top edge!',
                  moves: {
                    '5,0': {
                      solved: true,
                      feedback: 'Textbook Ladder! All 3 white stones are yours!',
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  {
    id: '2-3',
    chapterId: 'ch2',
    code: '2-3',
    title: 'Shut the Door!',
    tag: 'Door Capture',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: Your two upper black stones form an open doorway. Chase White into the doorway, then shut the door!',
    hint: 'Don’t block the doorway yourself — play on White’s right to herd it inside!',
    lesson: 'Herding an enemy stone into a narrow gate between your stones and then closing the top is called a "Door Capture" — trapped with nowhere to go!',
    board: [
      '.......',
      '.......',
      '..B.B..',
      '..BW...',
      '...B...',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '3,2': 'If you block the doorway first, White escapes out to the wide-open right!',
      },
      defaultWrong: 'Push White from the right so it has to step into the doorway!',
      moves: {
        '4,3': {
          feedback: 'Clever! White is forced right into your doorway!',
          reply: [3, 2],
          replyMessage: 'White stepped straight into the gate! Now slam the door shut at the top!',
          next: {
            hint: 'Play right on top of the escaping white stone to shut the door!',
            defaultWrong: 'Fill the last liberty at the top of the doorway!',
            moves: {
              '3,1': {
                solved: true,
                feedback: 'Slam! Door shut — both white stones captured!',
              },
            },
          },
        },
      },
    },
  },
  {
    id: '2-4',
    chapterId: 'ch2',
    code: '2-4',
    title: 'The Gentle Net (Geta)',
    tag: 'Net Capture',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: Touching White directly lets it slip away! Cast a loose diagonal "Net" to trap both exits at once!',
    hint: 'Don’t touch White directly — play one step diagonally up-right to throw a net over it!',
    lesson: 'Surrounding an enemy stone loosely from a diagonal step away is called a "Net" (Geta). Whichever direction White pushes, you can simply block and capture!',
    board: [
      '.......',
      '.......',
      '..B....',
      '..BW...',
      '...BB..',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '3,2': 'Direct Atari from above lets White break out to the right! Try a loose diagonal Net.',
        '4,3': 'Direct Atari from the right lets White break out upward! Try a loose diagonal Net.',
      },
      defaultWrong: 'Find the diagonal point up-and-right of the white stone to cast your Net!',
      moves: {
        '4,2': {
          feedback: 'Masterful Net! White is completely caught under your umbrella!',
          reply: [3, 2],
          replyMessage: 'White pushes upward trying to break the net — block its head!',
          next: {
            hint: 'Play directly above the escaping white stone to keep the net closed!',
            defaultWrong: 'Block right on top of the upper white stone!',
            moves: {
              '3,1': {
                feedback: 'Solid block! White has only one last exit to try!',
                reply: [4, 3],
                replyMessage: 'White makes a final push to the right — close the net and capture all 3!',
                next: {
                  hint: 'Fill the final liberty on the far right of White!',
                  defaultWrong: 'Play to the right of the newly placed white stone to capture all 3!',
                  moves: {
                    '5,3': {
                      solved: true,
                      feedback: 'Victory! All 3 white stones were trapped smoothly in your Net!',
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  {
    id: '2-5',
    chapterId: 'ch2',
    code: '2-5',
    title: 'Snapback: The Magic Sacrifice',
    tag: 'Snapback',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to play: White has 2 inside liberties. Bravely toss 1 black stone into White’s mouth — once White eats it, snap back and capture 8 stones!',
    hint: 'Be brave! Drop a black stone into either empty spot inside White’s ring!',
    lesson: 'Sacrificing 1 stone so that capturing it leaves your opponent in instant Atari — letting you immediately capture a big group — is the famous "Snapback"!',
    board: [
      '.BW.WB.',
      '.BW.WB.',
      '.BWWWB.',
      '..BBB..',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      defaultWrong: 'Don’t be shy! Toss 1 black stone right into one of the empty spots inside White!',
      moves: {
        '3,1': {
          feedback: 'Awesome sacrifice! You fed White a spicy stone!',
          reply: [3, 0],
          replyMessage: 'White greedily captured your 1 stone — and now all 8 white stones have only 1 liberty left! Snap back!',
          next: {
            hint: 'Play right back on the empty spot inside White to capture all 8 stones!',
            defaultWrong: 'Fill White’s single remaining liberty to snap back!',
            moves: {
              '3,1': {
                solved: true,
                feedback: 'WHOA!! Give up 1 stone, capture 8 back — that is the magic of Snapback!',
              },
            },
          },
        },
        '3,0': {
          feedback: 'Awesome sacrifice! You fed White a spicy stone!',
          reply: [3, 1],
          replyMessage: 'White captured your 1 stone — and now all 8 white stones have only 1 liberty left! Snap back!',
          next: {
            hint: 'Play right back on the top empty spot to capture all 8 white stones!',
            defaultWrong: 'Fill White’s single remaining liberty on the top edge!',
            moves: {
              '3,0': {
                solved: true,
                feedback: 'WHOA!! Give up 1 stone, capture 8 back — that is the magic of Snapback!',
              },
            },
          },
        },
      },
    },
  },

  // ================= CHAPTER 3: True Eyes, False Eyes & Living =================
  {
    id: '3-1',
    chapterId: 'ch3',
    code: '3-1',
    title: 'Protect Your True Eye',
    tag: 'True vs. False Eye',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to live: First judge if Black’s corner group is already safe, then fix the weak spot to secure two real eyes!',
    hint: 'Check the diagonal below the right eye — there is a gap! Connect it so White cannot turn it into a false eye.',
    lesson: 'A group with TWO separate True Eyes can NEVER be captured, because the opponent cannot fill both liberties at once. Always protect diagonal gaps so true eyes don’t become false eyes!',
    judgment: {
      question: 'Look at Black in the top-left corner. Is Black already completely safe?',
      options: [
        'Yes! Two empty spots always mean two true eyes.',
        'Not yet! The right eye has a diagonal gap — if White plays there, it becomes a False Eye!',
      ],
      correctIndex: 1,
      correctFeedback: 'Eagle eyes! On the edge, if the opponent controls a diagonal corner of your eye, it becomes a False Eye. Now fix the gap on the board!',
      wrongFeedback: 'Look closely at the diagonal below the right empty spot — if White plays there, that black stone gets put in Atari!',
    },
    board: [
      '.B.BW..',
      'BBB.WW.',
      'WWWWWW.',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '0,0': 'Never fill in your own true eye!',
        '2,0': 'Don’t fill the eye itself — connect the diagonal gap right below-right of it!',
      },
      defaultWrong: 'Find the empty diagonal gap right below the rightmost black stone!',
      moves: {
        '3,1': {
          solved: true,
          feedback: 'Rock solid! With that gap fixed, Black has two unbreakable true eyes and lives forever!',
        },
      },
    },
  },
  {
    id: '3-2',
    chapterId: 'ch3',
    code: '3-2',
    title: 'Straight Three: Split in Two',
    tag: 'Straight Three',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to live: Black has 3 empty points in a straight row (a "Straight Three"). How do you turn it into two true eyes in 1 move?',
    hint: 'Play right in the middle of the 3 empty spots to split them into a left eye and a right eye!',
    lesson: 'Three empty points in a row is called a "Straight Three." Playing the exact middle point divides it into two separate true eyes so your group lives!',
    board: [
      'WB...BW',
      'WBBBBBW',
      '.WWWWW.',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '2,0': 'Playing on the side only leaves one big eye — White would play the middle and kill you!',
        '4,0': 'Playing on the side only leaves one big eye — White would play the middle and kill you!',
      },
      defaultWrong: 'Look at the 3 empty points in a row on the top edge and split them right down the middle!',
      moves: {
        '3,0': {
          solved: true,
          feedback: 'Super smart! One stone split the room into two separate true eyes — Black is alive!',
        },
      },
    },
  },
  {
    id: '3-3',
    chapterId: 'ch3',
    code: '3-3',
    title: 'Capture to Make the Second Eye',
    tag: 'Capture to Live',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to live: Black only has 1 true eye in the corner. Capture the invading white stone to create your second true eye!',
    hint: 'That white stone on the top edge only has 1 liberty on its right. Capture it to open up a brand-new eye!',
    lesson: 'Sometimes your second eye is hiding right underneath an enemy stone! Capture the intruder to clear space for a life-saving eye.',
    board: [
      '.BW.W..',
      'BBBBW..',
      'WWWWW..',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '0,0': 'Don’t fill your only true eye in the corner! Look at the white stone on the top edge instead.',
      },
      defaultWrong: 'Find the single liberty of the invading white stone on the top edge and capture it!',
      moves: {
        '3,0': {
          solved: true,
          feedback: 'Fantastic! Capturing White opened up a second true eye — Black lives!',
        },
      },
    },
  },
  {
    id: '3-4',
    chapterId: 'ch3',
    code: '3-4',
    title: 'Bent Three: Find the Corner Bend',
    tag: 'Bent Three',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to live: These 3 empty spots bend around the corner (a "Bent Three"). Find the vital point to make two true eyes!',
    hint: 'To separate the two side spots into two independent eyes, play right on the corner bend!',
    lesson: 'Three empty points shaped like an L is called a "Bent Three." Its vital point is always the middle corner bend — claim it to make two separate eyes!',
    board: [
      '..BW...',
      '.BBW...',
      'BBBW...',
      'WWWW...',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '1,0': 'Playing there leaves the other 2 spaces connected as just ONE eye — not enough to live!',
        '0,1': 'Playing there leaves the other 2 spaces connected as just ONE eye — not enough to live!',
      },
      defaultWrong: 'Which of the 3 empty spots sits right in the middle connecting the other two?',
      moves: {
        '0,0': {
          solved: true,
          feedback: 'Bingo! Playing the corner bend splits the space into two separate true eyes!',
        },
      },
    },
  },
  {
    id: '3-5',
    chapterId: 'ch3',
    code: '3-5',
    title: 'T-Four: One Stone, Three Eyes!',
    tag: 'Pyramid Four',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to live: Black surrounds 4 empty points shaped like a letter "T" (Pyramid Four). Find the center vital point to live!',
    hint: 'Find where all three arms of the "T" meet — one stone there creates THREE separate eyes!',
    lesson: 'A T-shaped four-space eye ("Pyramid Four") always hinges on the central junction. Claim that one spot and you immediately make three rock-solid eyes!',
    judgment: {
      question: 'Look at this T-shaped Black group ("Pyramid Four"). Can Black live if Black plays first?',
      options: [
        'Yes! Playing the center junction of the T creates multiple true eyes.',
        'No, White has surrounded Black completely.',
      ],
      correctIndex: 0,
      correctFeedback: 'Spot on! Even when surrounded outside, claiming the T-junction guarantees life. Prove it on the board!',
      wrongFeedback: 'Don’t worry about the outside White wall! As long as Black can split the inside into 2 or more eyes, Black lives!',
    },
    board: [
      'WB...BW',
      'WBB.BBW',
      '.WBBBW.',
      '..WWW..',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '3,1': 'Playing the bottom leg leaves a Straight Three on top — White would play the middle and kill you!',
        '2,0': 'Playing on the side lets White steal the center junction and kill you!',
        '4,0': 'Playing on the side lets White steal the center junction and kill you!',
      },
      defaultWrong: 'Find the center intersection where all three arms of the T meet!',
      moves: {
        '3,0': {
          solved: true,
          feedback: 'Awesome!! One black stone just created THREE separate true eyes!',
        },
      },
    },
  },

  // ================= CHAPTER 4: Life & Death Foundations =================
  {
    id: '4-1',
    chapterId: 'ch4',
    code: '4-1',
    title: 'Destroy the Straight Three',
    tag: 'Kill Straight 3',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to kill: Now WHITE has a Straight Three on the edge! Judge life or death, then steal the vital point to kill White!',
    hint: 'Remember the Go proverb: "My opponent’s vital point is my vital point!" Play right where White wants to live.',
    lesson: '"The enemy’s vital point is your vital point!" In a Straight Three, whoever claims the middle first wins: White first lives, Black first kills!',
    judgment: {
      question: 'It is Black’s turn. Is this White Straight Three alive or dead?',
      options: [
        'White is already alive — Black cannot kill it.',
        'White dies! If Black plays the exact middle first, White can never make two eyes.',
      ],
      correctIndex: 1,
      correctFeedback: 'Exactly right! Straight Three depends on who plays the middle first. Go strike the vital point!',
      wrongFeedback: 'Remember Level 3-2? What happens if Black steals the middle splitting point before White can?',
    },
    board: [
      'BW...WB',
      'BWWWWWB',
      '.BBBBB.',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '2,0': 'Playing on the side isn’t sharp enough — strike directly at the center vital point!',
        '4,0': 'Playing on the side isn’t sharp enough — strike directly at the center vital point!',
      },
      defaultWrong: 'Remember where Black played in Level 3-2 to live — now steal that exact spot from White!',
      moves: {
        '3,0': {
          solved: true,
          feedback: 'Direct hit! Without the middle point, White can only ever make one eye and dies!',
        },
      },
    },
  },
  {
    id: '4-2',
    chapterId: 'ch4',
    code: '4-2',
    title: 'Shrink First, Then Strike!',
    tag: 'Reduce & Kill',
    difficulty: 3,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to kill: White’s room on the edge is too big to poke directly! First shrink White’s space from the left, then kill the Straight Three!',
    hint: 'Don’t jump inside yet! Step onto the 1st line right next to White’s left end to squeeze its eye space smaller.',
    lesson: 'Golden killing sequence: "Reduce from the outside first, then strike the vital point inside!" Jumping into a big space too early lets your opponent make two eyes.',
    board: [
      '......WB.',
      'BWWWWWWB.',
      'BBBBBBBB.',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
    ],
    tree: {
      wrongMoves: {
        '0,0': 'Staying in the corner is too gentle — White blocks and still has 4 spaces (Straight Four) to live! Step one spot further right.',
        '3,0': 'The room is too big to poke inside right away — White will block on the left and live! Squeeze from the left first.',
        '4,0': 'Too early to poke inside! First squeeze White’s space from the left edge.',
      },
      defaultWrong: 'Play on the top edge directly above the leftmost white stone to shrink White’s room!',
      moves: {
        '1,0': {
          feedback: 'Sharp 1st-line squeeze! You shrunk White’s room right down!',
          reply: [2, 0],
          replyMessage: 'White hastily blocked — leaving an exact Straight Three! Now strike the vital point!',
          next: {
            hint: 'White has 3 empty points in a row (Straight Three) — play right in the middle!',
            defaultWrong: 'Strike the exact middle of White’s remaining 3 spaces!',
            moves: {
              '4,0': {
                solved: true,
                feedback: 'Textbook 2-move kill! Squeeze first, then destroy the Straight Three!',
              },
            },
          },
        },
      },
    },
  },
  {
    id: '4-3',
    chapterId: 'ch4',
    code: '4-3',
    title: 'Square Four: Alive or Dead?',
    tag: 'Dead Shape',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to kill: White surrounds a 2×2 box in the corner (called a "Square Four"). Judge if it can live, then prove it on the board!',
    hint: 'Play any spot inside the 2×2 square. When White plays the opposite corner, play next to it to merge the eye into one!',
    lesson: 'A 2×2 block of four spaces is called a "Square Four." Memorize this classic rule: "Square Four is ALWAYS dead!" Even if White goes first, it can never split into two true eyes.',
    judgment: {
      question: 'Look at White’s 2×2 box ("Square Four") in the top-left corner. Can White make two true eyes?',
      options: [
        'Sure! Four empty spaces is plenty of room to live.',
        'No! A 2×2 Square Four is a famous dead shape — White can never make two separate eyes.',
      ],
      correctIndex: 1,
      correctFeedback: 'Spot on! "Square Four is always dead!" Let’s prove it by playing inside the square!',
      wrongFeedback: 'Even though there are 4 empty points, they are bunched in a 2×2 box — try picturing if any single white stone can ever divide them into 2 separate eyes!',
    },
    board: [
      '..WB...',
      '..WB...',
      'WWWB...',
      'BBBB...',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      defaultWrong: 'Play right inside the 2×2 Square Four in the top-left corner!',
      moves: {
        '1,1': {
          feedback: 'Inside the Square Four! Let’s see how White tries to resist!',
          reply: [0, 0],
          replyMessage: 'White grabbed the opposite corner — play either remaining spot inside to ruin both eyes!',
          next: {
            hint: 'Play either of the last 2 empty spots inside the square!',
            defaultWrong: 'Play one of the remaining empty intersections inside the 2×2 square!',
            moves: {
              '1,0': { solved: true, feedback: 'Proven! Even if White captures Black, only ONE eye remains — Square Four is always dead!' },
              '0,1': { solved: true, feedback: 'Proven! Even if White captures Black, only ONE eye remains — Square Four is always dead!' },
            },
          },
        },
        '0,0': {
          feedback: 'Inside the Square Four! Let’s see how White resists!',
          reply: [1, 1],
          replyMessage: 'White played the opposite corner — play either remaining spot inside to seal its fate!',
          next: {
            hint: 'Play either of the last 2 empty spots inside the square!',
            defaultWrong: 'Play one of the remaining empty intersections inside the 2×2 square!',
            moves: {
              '1,0': { solved: true, feedback: 'Proven! No matter what White does, only ONE eye is left — Square Four is dead!' },
              '0,1': { solved: true, feedback: 'Proven! No matter what White does, only ONE eye is left — Square Four is dead!' },
            },
          },
        },
        '1,0': {
          feedback: 'Inside the Square Four! Let’s see how White resists!',
          reply: [0, 1],
          replyMessage: 'White played the opposite corner — play either remaining spot inside to prove it’s dead!',
          next: {
            hint: 'Play either remaining empty spot inside the 2×2 square!',
            defaultWrong: 'Play one of the remaining empty intersections inside the 2×2 square!',
            moves: {
              '0,0': { solved: true, feedback: 'Proven! Square Four can never form two true eyes — White is dead!' },
              '1,1': { solved: true, feedback: 'Proven! Square Four can never form two true eyes — White is dead!' },
            },
          },
        },
        '0,1': {
          feedback: 'Inside the Square Four! Let’s see how White resists!',
          reply: [1, 0],
          replyMessage: 'White played the opposite corner — play either remaining spot inside to prove it’s dead!',
          next: {
            hint: 'Play either remaining empty spot inside the 2×2 square!',
            defaultWrong: 'Play one of the remaining empty intersections inside the 2×2 square!',
            moves: {
              '0,0': { solved: true, feedback: 'Proven! Square Four can never form two true eyes — White is dead!' },
              '1,1': { solved: true, feedback: 'Proven! Square Four can never form two true eyes — White is dead!' },
            },
          },
        },
      },
    },
  },
  {
    id: '4-4',
    chapterId: 'ch4',
    code: '4-4',
    title: 'Bulky Five: The One Vital Point',
    tag: 'Bulky Five',
    difficulty: 4,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to kill: White’s 5 spaces look like a little cleaver ("Bulky Five"). Find the ONE unique vital point to kill White!',
    hint: 'Count the empty neighbors of each spot inside: which ONE spot touches 3 other empty spots? That is the vital point!',
    lesson: 'A 5-space cleaver shape is called a "Bulky Five." It has only ONE vital point — the spot connecting the 2×2 body to the extra handle. Strike it first to kill!',
    judgment: {
      question: 'Look at this cleaver-shaped 5-space White group ("Bulky Five"). Can Black kill it playing first?',
      options: [
        'Five spaces is huge — Black can’t kill it.',
        'Yes! Striking the one vital point where the handle meets the 2×2 body kills White!',
      ],
      correctIndex: 1,
      correctFeedback: 'Sharp eyes! Now find the unique point inside Bulky Five that touches 3 other empty spots!',
      wrongFeedback: 'Don’t be fooled by the 5 empty spots! One key spot holds the whole eye shape together — steal it and White collapses!',
    },
    board: [
      'BW...WB',
      'BW..WWB',
      'BWWWWWB',
      '.BBBBB.',
      '.......',
      '.......',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '3,1': 'Oops! Playing underneath lets White take the top-middle vital point and split into two true eyes!',
        '2,1': 'Playing bottom-left lets White take the top-middle vital point and live!',
        '2,0': 'Playing left lets White claim the top-middle vital point and live!',
        '4,0': 'Playing the tip lets White claim the top-middle vital point and live!',
      },
      defaultWrong: 'Find the top-edge point that touches 3 other empty spots (left, right, and down)!',
      moves: {
        '3,0': {
          solved: true,
          feedback: 'Precision strike! You nailed the one vital point of Bulky Five — White is completely dead!',
        },
      },
    },
  },
  {
    id: '4-5',
    chapterId: 'ch4',
    code: '4-5',
    title: 'Crossed Five: Strike the Flower Heart',
    tag: 'Crossed Five',
    difficulty: 4,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to kill: White’s 5 empty points form a cute plus-shaped flower ("Crossed Five"). Where is the winning killer move?',
    hint: 'A flower has 4 petals and 1 center! If White gets the center it makes 4 eyes — steal the exact center first!',
    lesson: 'A plus-shaped five-space eye is called a "Crossed Five." Everything depends on the exact center: White there makes 4 eyes, Black there kills the entire group!',
    board: [
      'BBWWWBB',
      'BWW.WWB',
      'BW...WB',
      'BWW.WWB',
      'BBWWWBB',
      '.BBBBB.',
      '.......',
    ],
    tree: {
      wrongMoves: {
        '3,1': 'Poking a petal doesn’t stop White — White plays the center and gets 3 eyes!',
        '2,2': 'Poking a petal doesn’t stop White — White plays the center and lives!',
        '4,2': 'Poking a petal doesn’t stop White — White plays the center and lives!',
        '3,3': 'Poking a petal doesn’t stop White — White plays the center and lives!',
      },
      defaultWrong: 'Aim straight for the exact center of the 5-space plus flower!',
      moves: {
        '3,2': {
          solved: true,
          feedback: 'Bullseye right in the flower’s heart! Crossed Five is completely defeated!',
        },
      },
    },
  },

  // ================= CHAPTER 5: Advanced Tsumego & Judgment =================
  {
    id: '5-1',
    chapterId: 'ch5',
    code: '5-1',
    title: 'Straight Four Under Attack!',
    tag: 'Unconditional Life',
    difficulty: 3,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Black to live: White just invaded your "Straight Four" eye space! Judge whether Black can still live, then play the winning answer!',
    hint: 'A Straight Four has TWO vital points! White took one, so simply claim the other vital point right beside it!',
    lesson: 'Compare the classic shapes: Straight Three depends on whose turn it is, Square Four is always dead, and Straight Four is ALWAYS ALIVE because it has two miai vital points!',
    judgment: {
      question: 'White just jumped inside Black’s "Straight Four" eye space. Can Black still live?',
      options: [
        'Oh no, White ruined the eye — Black is dead.',
        'Totally alive! Straight Four has two vital points: White took one, so Black takes the other for two eyes!',
      ],
      correctIndex: 1,
      correctFeedback: 'Brilliant judgment! Now claim the other vital point right next to the invading white stone!',
      wrongFeedback: 'Don’t panic! A Straight Four is 1 space wider than a Straight Three — even if White pokes one middle spot, Black still has the second middle spot!',
    },
    board: [
      '.WB.W..BW',
      '.WBBBBBBW',
      '..WWWWWW.',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
    ],
    tree: {
      wrongMoves: {
        '3,0': 'Playing on the left lets White play the other vital point on the right and kill you!',
        '6,0': 'Playing on the far right lets White steal the spot beside it and leave you with only 1 eye!',
      },
      defaultWrong: 'Play right beside the invading white stone (to its right) to divide two separate true eyes!',
      moves: {
        '5,0': {
          solved: true,
          feedback: 'Effortless life! You split into two true eyes and trapped the invading white stone!',
        },
      },
    },
  },
  {
    id: '5-2',
    chapterId: 'ch5',
    code: '5-2',
    title: 'Wedge to Falsify the Eye',
    tag: 'Eye-Breaking Tesuji',
    difficulty: 4,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to kill: White’s corner looks like it has two eyes — but there is a hidden weakness! Judge it first, then find the eye-breaking wedge!',
    hint: 'Look at the 3 white stones on the right — they only have 2 liberties! Wedge underneath to put them in Atari and force White to fill its own eye!',
    lesson: 'Never give up just because a group looks like it has two eyes! Check for low-liberty cutting points — forcing your opponent to fill their own eye is a pro-level tesuji!',
    judgment: {
      question: 'White in the top-left looks like it has two eyes. Can Black kill it playing first?',
      options: [
        'No, White already has two true eyes.',
        'Yes! The 3 white stones on the right are short of liberties — wedging underneath forces White to fill its own eye!',
      ],
      correctIndex: 1,
      correctFeedback: 'Master-level reading! Now wedge underneath those 3 white stones and watch White get forced to ruin its own eye!',
      wrongFeedback: 'Count the liberties of the 3 white stones on the right side — they aren’t solidly connected to the left group yet!',
    },
    board: [
      '.W.WWB...',
      'WWW.WB...',
      'BBBBBB...',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
    ],
    tree: {
      defaultWrong: 'Find the empty wedge point underneath the right-hand white group to put it into Atari!',
      moves: {
        '3,1': {
          feedback: 'Razor-sharp wedge! Those 3 white stones are in Atari!',
          reply: [2, 0],
          replyMessage: 'White was forced to connect — filling in its own second eye! White is dead!',
          next: null,
          solved: true,
        },
      },
    },
  },
  {
    id: '5-3',
    chapterId: 'ch5',
    code: '5-3',
    title: 'Connect-and-Die (Oitoshi)',
    tag: 'Connect & Die',
    difficulty: 4,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: 'Black to capture: First judge whether this surrounded white group can be captured, then use "Connect-and-Die" to take all of it!',
    hint: 'You can’t jump directly into the center (no liberties) — squeeze from the top or bottom on the outside to force White into Connect-and-Die!',
    lesson: 'When connecting two groups leaves the whole combined group with only 1 liberty so it gets captured anyway, that’s called "Connect-and-Die" (Shortage of Liberties)!',
    judgment: {
      question: 'White is surrounded but has an empty tiger’s mouth in the middle. Can Black capture all of White?',
      options: [
        'No, White will just connect in the middle and survive.',
        'Yes! Squeezing from the outside forces White to connect — leaving the whole group with just 1 liberty!',
      ],
      correctIndex: 1,
      correctFeedback: 'Awesome tactical insight! Now squeeze from outside and spring the Connect-and-Die trap!',
      wrongFeedback: 'Imagine White connecting in the middle after Black squeezes from the outside — how many liberties would all 7 white stones have left?',
    },
    board: [
      '.BWW.B...',
      '.BW.WB...',
      '.BWW.B...',
      '..BBB....',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
    ],
    tree: {
      defaultWrong: 'Squeeze from above or below the rightmost white stone to force White into Connect-and-Die!',
      moves: {
        '4,0': {
          feedback: 'Clever squeeze! Let’s see if White dares to connect!',
          reply: [3, 1],
          replyMessage: 'White connected in the middle — and now all 7 white stones share only 1 liberty! Capture them all!',
          next: {
            hint: 'Fill the single liberty at the bottom-right of the 7-stone white group!',
            defaultWrong: 'Find the single remaining liberty of all 7 connected white stones!',
            moves: {
              '4,2': {
                solved: true,
                feedback: 'BOOM!! Textbook Connect-and-Die — 7 white stones captured in one sweep!',
              },
            },
          },
        },
        '4,2': {
          feedback: 'Clever squeeze! Let’s see if White dares to connect!',
          reply: [3, 1],
          replyMessage: 'White connected in the middle — and now all 7 white stones share only 1 liberty! Capture them all!',
          next: {
            hint: 'Fill the single liberty on the top edge to capture all 7 white stones!',
            defaultWrong: 'Find the single remaining liberty of all 7 connected white stones!',
            moves: {
              '4,0': {
                solved: true,
                feedback: 'BOOM!! Textbook Connect-and-Die — 7 white stones captured in one sweep!',
              },
            },
          },
        },
      },
    },
  },
  {
    id: '5-4',
    chapterId: 'ch5',
    code: '5-4',
    title: 'Grand Finale: Corner Bulky Five Life',
    tag: 'Master Tsumego',
    difficulty: 5,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: 'Final Boss (Black to live): Black has a "Bulky Five" in the corner. Judge life or death first, then fight off White’s attack in 2 moves to live!',
    hint: 'Remember Bulky Five from Level 4-4! Claim the 1st-line vital point where the handle meets the 2×2 body first!',
    lesson: 'Congratulations on clearing all 24 levels!! You have mastered captures, all 5 capture tactics, true/false eyes, and the classic life-and-death shapes. Now go challenge KataGo AI or a friend in Match Mode!',
    judgment: {
      question: 'Final Judgment: Black has a "Bulky Five" in the top-left corner. Can Black live playing first?',
      options: [
        'No, Bulky Five is always dead.',
        'Yes! Claim Bulky Five’s vital point first, and if White invades, capture the intruder to make true eyes!',
      ],
      correctIndex: 1,
      correctFeedback: 'Champion-level reading! In Bulky Five, whoever claims the vital point first wins. Play Move 1 now!',
      wrongFeedback: 'Think back to Level 4-4: Black killed White by stealing Bulky Five’s vital point. Now Black gets to claim that vital point first!',
    },
    board: [
      '...BW....',
      '..BBW....',
      'BBBBW....',
      'WWWWW....',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
    ],
    tree: {
      wrongMoves: {
        '1,1': 'Playing there lets White steal the 1st-line Bulky Five vital point and kill you!',
        '0,1': 'White steals the 1st-line vital point and kills you!',
        '0,0': 'Hiding in the corner lets White take the Bulky Five vital point!',
        '2,0': 'Playing the tip lets White take the vital point and reduce you to a dead Square Four!',
      },
      defaultWrong: 'Find the 1st-line vital point of Bulky Five that touches 3 other empty spots!',
      moves: {
        '1,0': {
          feedback: 'Vital point claimed! You already secured your first true eye on the right!',
          reply: [1, 1],
          replyMessage: 'White dives inside trying to ruin your second eye — capture that intruder now!',
          next: {
            hint: 'The invading white stone only has 1 liberty on its left — capture it to make three true eyes!',
            defaultWrong: 'Fill the single liberty to the left of the invading white stone!',
            moves: {
              '0,1': {
                solved: true,
                feedback: 'GRAND FINALE CLEARED!! Capturing White gives you THREE true eyes — you are a true Junior Go Master!',
              },
            },
          },
        },
      },
    },
  },
];

function mergeTreeText(baseNode, zhNode) {
  if (!baseNode || !zhNode) return baseNode;
  const merged = { ...baseNode };
  if (zhNode.hint) merged.hint = zhNode.hint;
  if (zhNode.defaultWrong) merged.defaultWrong = zhNode.defaultWrong;
  if (zhNode.wrongMoves) merged.wrongMoves = { ...(baseNode.wrongMoves || {}), ...zhNode.wrongMoves };
  if (baseNode.moves && zhNode.moves) {
    merged.moves = {};
    for (const [k, br] of Object.entries(baseNode.moves)) {
      const zbr = zhNode.moves[k];
      if (!zbr) {
        merged.moves[k] = br;
      } else {
        merged.moves[k] = {
          ...br,
          ...(zbr.feedback ? { feedback: zbr.feedback } : {}),
          ...(zbr.replyMessage ? { replyMessage: zbr.replyMessage } : {}),
          ...(br.next && zbr.next ? { next: mergeTreeText(br.next, zbr.next) } : {}),
        };
      }
    }
  }
  return merged;
}

export function getChapters(lang = getLang()) {
  if (lang !== 'zh') return CHAPTERS;
  return CHAPTERS.map((ch) => {
    const zh = CHAPTERS_ZH[ch.id];
    return zh ? { ...ch, title: zh.title, subtitle: zh.subtitle } : ch;
  });
}

export function getLevels(lang = getLang()) {
  if (lang !== 'zh') return LEVELS;
  return LEVELS.map((lvl) => {
    const zh = LEVELS_ZH[lvl.id];
    if (!zh) return lvl;
    return {
      ...lvl,
      title: zh.title,
      tag: zh.tag,
      prompt: zh.prompt,
      hint: zh.hint,
      lesson: zh.lesson,
      judgment:
        lvl.judgment && zh.judgment
          ? {
              ...lvl.judgment,
              question: zh.judgment.question,
              options: zh.judgment.options,
              correctFeedback: zh.judgment.correctFeedback,
              wrongFeedback: zh.judgment.wrongFeedback,
            }
          : lvl.judgment,
      tree: mergeTreeText(lvl.tree, zh.tree),
    };
  });
}

export function getLevelById(id, lang = getLang()) {
  const list = getLevels(lang);
  return list.find((l) => l.id === id) || list[0];
}

export function getLevelsByChapter(chapterId, lang = getLang()) {
  return getLevels(lang).filter((l) => l.chapterId === chapterId);
}
