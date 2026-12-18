/**
 * 24 Progressive Kids Go Levels across 5 Chapters
 * Chapter 1: 认识「气」与吃子入门 (Capture Basics, 5x5 & 7x7)
 * Chapter 2: 吃子小妙招 (Capture Techniques, 7x7)
 * Chapter 3: 真眼、假眼与做活 (Eyes & Living Shapes, 7x7)
 * Chapter 4: 初级死活判断 — 杀棋与活棋 (Life & Death Foundations, 7x7 & 9x9)
 * Chapter 5: 进阶死活与手筋挑战 (Advanced Tsumego & Judgment, 9x9)
 */

import { BLACK } from '../engine/goEngine.js';

export const CHAPTERS = [
  {
    id: 'ch1',
    number: 1,
    title: '认识「气」与吃子入门',
    subtitle: '学会数棋子的呼吸，一口气吃掉白子！',
    icon: '🌱',
    color: '#3EA86B',
  },
  {
    id: 'ch2',
    number: 2,
    title: '吃子小妙招',
    subtitle: '双打吃、征吃、门吃、枷吃、倒扑五大绝招！',
    icon: '⚡',
    color: '#F59E0B',
  },
  {
    id: 'ch3',
    number: 3,
    title: '真眼、假眼与做活',
    subtitle: '认识真假眼，学会做出两只眼让棋子永远活着！',
    icon: '👀',
    color: '#3B82F6',
  },
  {
    id: 'ch4',
    number: 4,
    title: '初级死活判断与杀棋',
    subtitle: '敌之要点即我之要点！判断直三、方四、刀把五、梅花五！',
    icon: '🎯',
    color: '#EC4899',
  },
  {
    id: 'ch5',
    number: 5,
    title: '进阶死活与手筋大挑战',
    subtitle: '先判断生死，再用直四、破眼、接不归、角部手筋通关！',
    icon: '👑',
    color: '#8B5CF6',
  },
];

export const LEVELS = [
  // ================= CHAPTER 1: 认识「气」与吃子入门 =================
  {
    id: '1-1',
    chapterId: 'ch1',
    code: '1-1',
    title: '吃掉小孤子',
    tag: '提子入门',
    difficulty: 1,
    size: 5,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先提子：中间的白子只剩最后 1 口「气」啦，堵住它就能把白子提掉！',
    hint: '找找白子正下方唯一空着的十字交叉点，那就是白子的最后一口气！',
    lesson: '围棋里的棋子需要「气」（上下左右的空交叉点）才能呼吸。当对方棋子没有气时，就能把它从棋盘上提掉！',
    board: [
      '.....',
      '..B..',
      '.BWB.',
      '.....',
      '.....',
    ],
    tree: {
      defaultWrong: '白子还有气在呼吸呢！看看白子紧挨着的下面那个空点吧！',
      moves: {
        '2,3': {
          solved: true,
          feedback: '砰！白子没有气啦，你成功吃掉了第一颗棋子！',
        },
      },
    },
  },
  {
    id: '1-2',
    chapterId: 'ch1',
    code: '1-2',
    title: '边线围捕',
    tag: '边上提子',
    difficulty: 1,
    size: 5,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先提子：边线上的白子天生只有 3 口气，现在已被围住 2 口，快吃掉它！',
    hint: '边上的白子只剩右边那 1 口气啦，点在第一线右边！',
    lesson: '棋子在中间有 4 口气，在边上只有 3 口气，所以靠边的棋子更容易被吃掉哦！',
    board: [
      '.BW..',
      '..B..',
      '.....',
      '.....',
      '.....',
    ],
    tree: {
      defaultWrong: '再数数白子上下左右剩下的空点，只剩 1 个哦！',
      moves: {
        '3,0': {
          solved: true,
          feedback: '太棒啦！边上的白子无路可逃，被稳稳提掉！',
        },
      },
    },
  },
  {
    id: '1-3',
    chapterId: 'ch1',
    code: '1-3',
    title: '角落大丰收',
    tag: '一次提2子',
    difficulty: 1,
    size: 5,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先提子：角落里两颗手拉手的白子共呼吸，只剩最后 1 口气，一举全吃！',
    hint: '看看左上角两颗白子下方还剩哪个空点没有被黑子堵住？',
    lesson: '连在一起的同色棋子是一家人，大家共用「气」。堵住最后一口气，就能把一整块全提掉！',
    board: [
      'WWB..',
      '.BB..',
      '.....',
      '.....',
      '.....',
    ],
    tree: {
      defaultWrong: '要紧贴着左上角的白子，堵住它们最后那一口气哦！',
      moves: {
        '0,1': {
          solved: true,
          feedback: '大丰收！一口气吃掉了两颗角落白子！',
        },
      },
    },
  },
  {
    id: '1-4',
    chapterId: 'ch1',
    code: '1-4',
    title: '往边上赶着吃',
    tag: '2步追击',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先吃子：白子有 2 口气，先「打吃」把它往边线赶，千万别让它逃到中间！',
    hint: '白子有上面和右边两口气，堵住右边就能把它赶向气更少的边线！',
    lesson: '吃子口诀：「往边上赶，往角里赶」！把白子往一路边线打吃，它跑也跑不掉！',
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
        '2,0': '哎呀，堵住上面后，白子会往右边宽阔的空地逃跑哦！试试堵住右边！',
      },
      defaultWrong: '先选一个方向「打吃」白子，把它往边线上赶！',
      moves: {
        '3,1': {
          feedback: '好棋！打吃！把白子往边线上赶！',
          reply: [2, 0],
          replyMessage: '白子逃到了边线上，但两颗白子只剩最后 1 口气啦，快收网！',
          next: {
            hint: '白子已经跑到第一线了，堵住它右边唯一的一口气就能全吃！',
            defaultWrong: '快堵住边上两颗白子剩下的唯一一口气！',
            moves: {
              '3,0': {
                solved: true,
                feedback: '漂亮！成功把白子赶到边上两步全吃！',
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
    title: '危急反吃救自己',
    tag: '反提救子',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先救子：中间那颗黑子只剩 1 口气好危险！快找办法先提掉白子来救自己！',
    hint: '仔细看！左边两颗白子和中间那颗黑子共用同一个关键交叉点！',
    lesson: '当自己被叫吃时，先看看能不能「反提」对方的棋子！提掉对方后，自己立刻就多出好多气啦！',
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
      defaultWrong: '找找左边两颗白子的最后一口气在哪里，下那里能一举两得！',
      moves: {
        '3,2': {
          solved: true,
          feedback: '绝地反击！提掉两颗白子，自己也瞬间安全啦！',
        },
      },
    },
  },

  // ================= CHAPTER 2: 吃子小妙招 =================
  {
    id: '2-1',
    chapterId: 'ch2',
    code: '2-1',
    title: '双打吃：一石二鸟',
    tag: '双打吃',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先吃子：两颗白子各剩 2 口气，用一招同时叫吃两颗白子，让它顾头不顾尾！',
    hint: '找找两颗白子共同挨着的那个空点！',
    lesson: '一着棋同时打吃对方两块棋，叫做「双打吃」。对方一次只能救一块，另一块就是我们的囊中之物！',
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
        '1,2': '只打吃上面这颗的话，白子在中间一连，两颗就都救活啦！',
        '3,4': '只打吃下面这颗的话，白子在中间一连，两颗就都救活啦！',
      },
      defaultWrong: '找那个同时紧挨着两颗白子的交叉点哦！',
      moves: {
        '3,2': {
          feedback: '妙手「双打吃」！两颗白子同时只剩 1 口气啦！',
          reply: [1, 2],
          replyMessage: '白子拼命救出了左边那颗，快把下面那颗提掉吧！',
          next: {
            hint: '下面那颗白子还剩正下方最后 1 口气！',
            defaultWrong: '快提掉下面那颗只剩 1 口气的白子！',
            moves: {
              '3,4': {
                solved: true,
                feedback: '一石二鸟！双打吃成功吃掉白子！',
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
    title: '征吃初体验：扭羊头',
    tag: '征吃',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先吃子：一步步连续打吃，像「扭羊头」一样把白子赶到边线上全部吃掉！',
    hint: '第一步先从右边打吃，别让白子往右边开阔地逃跑！',
    lesson: '连续左右交替打吃、把白子赶向边线吃掉的方法叫做「征吃」（也叫扭羊头）。还要留心前方有没有接应的白子哦！',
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
        '4,1': '从上面打吃的话，白子会往右跑去和远处的白子汇合哦！',
      },
      defaultWrong: '先堵住右边，把白子往上方边线赶！',
      moves: {
        '5,2': {
          feedback: '第一步打吃漂亮！白子只能往上跑！',
          reply: [4, 1],
          replyMessage: '白子往上逃了一步，小心右边有接应的白子，继续从右边打吃它！',
          next: {
            hint: '继续堵住白子右边，别让它连上角落那颗白子！',
            wrongMoves: {
              '4,0': '如果堵上面，白子往右一长就和右边的接应白子连上逃跑啦！',
            },
            defaultWrong: '记住往边上赶，从右边继续打吃！',
            moves: {
              '5,1': {
                feedback: '太聪明了！切断接应，把白子彻底逼上第一线！',
                reply: [4, 0],
                replyMessage: '白子被逼到了边线，3 颗白子只剩最后 1 口气啦，一举收网！',
                next: {
                  hint: '堵住最上面那排白子右边唯一的一口气！',
                  defaultWrong: '白子就在最上面，堵住它右边最后一口气！',
                  moves: {
                    '5,0': {
                      solved: true,
                      feedback: '完美征吃！3 颗白子被乖乖送进碗里啦！',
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
    title: '门吃：关门打狗',
    tag: '门吃',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先吃子：黑棋在白子上方搭好了一扇「小门」，把白子往门里赶再关门吃掉它！',
    hint: '先堵住白子右边，逼它往两颗黑子中间的「门洞」里钻！',
    lesson: '把对方赶进我方两颗子搭好的「门洞」里再一举关门提掉，叫做「门吃」，是不是很像关门打狗呢？',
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
        '3,2': '把门自己堵上了，白子就会往右边开阔处逃走啦！',
      },
      defaultWrong: '别堵门洞，从右边把白子赶进门洞里！',
      moves: {
        '4,3': {
          feedback: '好主意！逼白子往门洞里钻！',
          reply: [3, 2],
          replyMessage: '白子果然钻进了门洞，快把门顶关上全吃！',
          next: {
            hint: '在门洞正上方落子，关上大门提掉两颗白子！',
            defaultWrong: '堵住白子头顶最后一口气就关门大吉啦！',
            moves: {
              '3,1': {
                solved: true,
                feedback: '咔嚓！关门打狗成功，两颗白子全部拿下！',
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
    title: '枷吃：温柔的大网',
    tag: '枷吃',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先吃子：直接紧贴着打吃会被白子逃掉！试试隔着斜对角撒一张「大网」罩住它！',
    hint: '别紧贴白子，下在白子右上方的斜对角，像张开一张网罩住两个出口！',
    lesson: '不直接紧贴打吃，而是隔一路斜着罩住对方，让它往哪冲都被挡住，这叫「枷吃」（大网吃子）！',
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
        '3,2': '直接紧贴打吃，白子往右一逃就跑进大空地啦！试试斜着撒网！',
        '4,3': '直接从右边紧贴打吃，白子往上一冲就逃跑啦！试试斜着罩住它！',
      },
      defaultWrong: '找找白子右上方斜对角那个点，像帽子一样罩住它！',
      moves: {
        '4,2': {
          feedback: '哇！高手妙招「枷吃」！白子被罩进大网里啦！',
          reply: [3, 2],
          replyMessage: '白子试图往上硬冲，快挡住它的头顶！',
          next: {
            hint: '堵住往上冲的白子的头顶，别让它出网！',
            defaultWrong: '快挡在冲出来的白子正上方！',
            moves: {
              '3,1': {
                feedback: '挡得好！白子只剩右边最后一个出口了！',
                reply: [4, 3],
                replyMessage: '白子做最后挣扎往右冲，快收网全吃！',
                next: {
                  hint: '堵住右边冲出来的白子的最后一口气！',
                  defaultWrong: '在最右边那颗白子的右侧落子就能全吃！',
                  moves: {
                    '5,3': {
                      solved: true,
                      feedback: '大获全胜！3 颗白子在温柔的大网里插翅难飞！',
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
    title: '倒扑：神奇的弃子反提',
    tag: '倒扑',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先吃子：白棋围着两口内气。勇敢往白棋嘴里送 1 颗黑子，等它吃下去再反吃一大片！',
    hint: '大胆下在白棋中间的任意一口空点里，送它 1 颗「小辣椒」！',
    lesson: '先故意送一颗子让对方提掉，使对方立刻变成只剩 1 口气，再反手提掉对方一大块，这就是大名鼎鼎的「倒扑」！',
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
      defaultWrong: '勇敢点！往白棋中间的空位里送一颗黑子进去！',
      moves: {
        '3,1': {
          feedback: '漂亮的一「扑」！把小辣椒送进白棋嘴里啦！',
          reply: [3, 0],
          replyMessage: '白棋贪心地提掉了你的黑子，但现在 8 颗白子只剩 1 口气啦！快反提！',
          next: {
            hint: '再下回刚才那个空位，一口气反提 8 颗白子！',
            defaultWrong: '看准白棋中间剩下的唯一一口气，反吃回去！',
            moves: {
              '3,1': {
                solved: true,
                feedback: '太震撼啦！舍弃 1 子反吃 8 颗白子，这就是神奇的「倒扑」！',
              },
            },
          },
        },
        '3,0': {
          feedback: '漂亮的一「扑」！把小辣椒送进白棋嘴里啦！',
          reply: [3, 1],
          replyMessage: '白棋提掉了你的黑子，但现在 8 颗白子只剩 1 口气啦！快反提！',
          next: {
            hint: '再下回上面那个空位，一口气反提 8 颗白子！',
            defaultWrong: '看准白棋最上面剩下的唯一一口气，反吃回去！',
            moves: {
              '3,0': {
                solved: true,
                feedback: '太震撼啦！舍弃 1 子反吃 8 颗白子，这就是神奇的「倒扑」！',
              },
            },
          },
        },
      },
    },
  },

  // ================= CHAPTER 3: 真眼、假眼与做活 =================
  {
    id: '3-1',
    chapterId: 'ch3',
    code: '3-1',
    title: '守护真眼：补上缺口',
    tag: '真眼与假眼',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先做活：先判断左上角黑棋的眼位安不安全，再落子补齐两只稳稳的「真眼」！',
    hint: '看看右边那只眼下方斜角是不是有个缺口？赶快把缺口粘上！',
    lesson: '围棋里只要拥有「两只独立的真眼」，白棋永远无法同时填满两口气，棋子就永远活下来啦！千万别让缺口把真眼变成假眼！',
    judgment: {
      question: '先来判断一下：左上角的黑棋现在安全了吗？',
      options: [
        '已经安全了，有两个空就是两只真眼',
        '还不安全！右边那个眼的斜角有缺口，被白棋一占就会变成「假眼」，必须补一手！',
      ],
      correctIndex: 1,
      correctFeedback: '火眼金睛！边上的眼如果斜角被敌人占领就会变成假眼！快在棋盘上补好缺口吧！',
      wrongFeedback: '仔细看右边那个眼的右下方斜角，那里空着呢，白棋下在那里就会把黑子叫吃破坏眼位哦！',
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
        '0,0': '千万别自己填掉自己的真眼呀！',
        '2,0': '别把眼填上哦，要补住眼位斜角外面的缺口！',
      },
      defaultWrong: '找找右边黑子下方断开的那个虎口缺口！',
      moves: {
        '3,1': {
          solved: true,
          feedback: '稳如泰山！补好缺口后，黑棋拥有两只坚不可摧的真眼，活棋啦！',
        },
      },
    },
  },
  {
    id: '3-2',
    chapterId: 'ch3',
    code: '3-2',
    title: '直三做活：一分为二',
    tag: '直三做活',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先做活：黑棋在边上围出了连成一排的 3 个空（叫做「直三」），怎么一步变出两只真眼？',
    hint: '把 3 个连着的空从正中间切开，左右就会各剩 1 只真眼啦！',
    lesson: '三个连成直线的空叫「直三」。抢占正中间的「要点」，就能一分为二做出两只真眼活棋！',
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
        '2,0': '下在左边只剩下一只大眼，白棋一占中间黑棋就活不了啦！要下在正中间！',
        '4,0': '下在右边只剩下一只大眼，白棋一占中间黑棋就活不了啦！要下在正中间！',
      },
      defaultWrong: '看看黑棋里排成一排的 3 个空，下在正中间试试！',
      moves: {
        '3,0': {
          solved: true,
          feedback: '太聪明啦！一分为二做出左右两只真眼，白棋怎么都吃不掉！',
        },
      },
    },
  },
  {
    id: '3-3',
    chapterId: 'ch3',
    code: '3-3',
    title: '提子做出第二只眼',
    tag: '提子做活',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先做活：黑棋在角上只有 1 只真眼，快提掉那颗闯进来的白子，做出第二只真眼！',
    hint: '上面那颗白子只剩右边 1 口气，提掉它，原来的位置就变成第二只真眼啦！',
    lesson: '有时候第二只眼就藏在敌人的棋子下面！果断提掉捣乱的白子，腾出的空位就是救命的真眼！',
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
        '0,0': '别填掉自己唯一的真眼呀！看看右边那颗白子！',
      },
      defaultWrong: '找找闯进黑棋边上的那颗白子，堵住它最后一口气提掉它！',
      moves: {
        '3,0': {
          solved: true,
          feedback: '妙极了！提掉白子后腾出第二只真眼，左上角黑棋稳稳活啦！',
        },
      },
    },
  },
  {
    id: '3-4',
    chapterId: 'ch3',
    code: '3-4',
    title: '曲三做活：拐角要点',
    tag: '曲三做活',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先做活：左上角 3 个空拐了个弯（叫做「曲三」），找准拐角要点一步做活！',
    hint: '想把拐弯的 3 个空一分为二，必须下在最左上角的那个拐点上！',
    lesson: '拐弯的三个空叫「曲三」，它的要点就是中间的「拐点」。占住拐点，立刻分成两只独立的真眼！',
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
        '1,0': '下这里后，剩下的两个空连在一起只有 1 只眼，不够活哦！',
        '0,1': '下这里后，剩下的两个空连在一起只有 1 只眼，不够活哦！',
      },
      defaultWrong: '看看左上角拐弯的 3 个空，谁在正中间连接着另外两个空呢？',
      moves: {
        '0,0': {
          solved: true,
          feedback: 'Bingo！下在拐点瞬间变出两只独立真眼，曲三活棋成功！',
        },
      },
    },
  },
  {
    id: '3-5',
    chapterId: 'ch3',
    code: '3-5',
    title: '丁四做活：一子生三眼',
    tag: '丁四做活',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先做活：黑棋围出一个像字母「T」的 4 个空（叫做「丁四」），找出中心要点稳稳做活！',
    hint: '看看字母 T 的三条腿交汇在哪个交叉点？下那里一口气能分出三只眼！',
    lesson: '「丁四」（像 T 字或小雨伞的 4 个空）的生死全看 T 字交叉中心点！占住它不仅能活，还能变出三只真眼！',
    judgment: {
      question: '看看这个像字母 T 一样的「丁四」黑棋，黑棋先走能不能活？',
      options: [
        '能活！占住 T 字交叉中心点就能分出真眼',
        '活不了，白棋围得太严实了',
      ],
      correctIndex: 0,
      correctFeedback: '判断正确！丁四只要抢占中心要点就能活棋！快落子试一试！',
      wrongFeedback: '别被白棋吓到啦！只要内部能分出两只或更多真眼，围得再紧也能活哦！',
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
        '3,1': '下在下面那条腿上，上面会变成「直三」，轮到白棋一点中间黑棋就死了！',
        '2,0': '下在边上会让白棋抢占中心点破眼哦！',
        '4,0': '下在边上会让白棋抢占中心点破眼哦！',
      },
      defaultWrong: '找找 T 字形 4 个空正中央那个交汇点！',
      moves: {
        '3,0': {
          solved: true,
          feedback: '太酷了！一颗黑子瞬间变出三只真眼，固若金汤！',
        },
      },
    },
  },

  // ================= CHAPTER 4: 初级死活判断 — 杀棋与活棋 =================
  {
    id: '4-1',
    chapterId: 'ch4',
    code: '4-1',
    title: '破眼杀棋：点杀直三',
    tag: '点杀直三',
    difficulty: 2,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先杀白：这回换成白棋在边上摆出了「直三」！判断生死，并抢占要点杀掉白棋！',
    hint: '记住围棋名言「敌之要点即我之要点」——白棋最想下在哪里做两眼，黑棋就先下在哪里！',
    lesson: '「敌之要点即我之要点」！直三是典型的先手决定生死：白先下中间就活，黑先点中间就杀！',
    judgment: {
      question: '轮到黑棋先下，这块边上的「直三」白棋是死是活？',
      options: [
        '白棋已经活了，黑棋杀不掉',
        '白棋会死！黑棋只要抢先点在正中间，白棋就做不出两只眼',
      ],
      correctIndex: 1,
      correctFeedback: '完全正确！直三是「谁先抢到中间谁赢」！快点杀它吧！',
      wrongFeedback: '想想我们在 3-2 学过的直三：如果黑棋抢先占住白棋的做眼要点呢？',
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
        '2,0': '下在旁边的话，白棋反手一挡还是有机会做眼哦，要直接点中要害！',
        '4,0': '下在旁边的话，白棋反手一挡还是有机会做眼哦，要直接点中要害！',
      },
      defaultWrong: '想想刚才黑棋「直三做活」是下在哪里，现在换黑棋去抢占那个点！',
      moves: {
        '3,0': {
          solved: true,
          feedback: '一剑封喉！点杀直三，白棋无论怎么挣扎都只能做出一只眼，全军覆没！',
        },
      },
    },
  },
  {
    id: '4-2',
    chapterId: 'ch4',
    code: '4-2',
    title: '先缩小再点杀：两步杀白',
    tag: '缩小眼位',
    difficulty: 3,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先杀白：白棋边上空位太大了！先从左侧一路「扳」进去缩小白棋眼位，再点杀直三！',
    hint: '第一步别急着往里面点！先紧挨着最左边的白子头上「扳」进去缩小它的空间！',
    lesson: '杀棋黄金两步法：「先缩小眼位，再内部点眼」！直接往大空间里点容易让对方左右逢源做出两眼！',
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
        '0,0': '退在最角落太温和啦，白棋一挡还能剩下 4 个空（直四）活棋哦！要再往里跨一步「扳」！',
        '3,0': '空间太大直接点眼，白棋在左边一挡就做出两只眼活啦！先从左边缩小眼位！',
        '4,0': '空间太大直接点眼，白棋在左边一挡就活啦！先从左边一路扳进去！',
      },
      defaultWrong: '看看最左边黑子的右上方第一线，往前「扳」一步缩小白棋的地盘！',
      moves: {
        '1,0': {
          feedback: '高手第一手「一路扳」！狠狠压缩了白棋的生存空间！',
          reply: [2, 0],
          replyMessage: '白棋赶紧挡住，但剩下的空间正好变成了「直三」！快点杀！',
          next: {
            hint: '白棋剩下 3 个连成一排的空（直三），抢占正中间要点！',
            defaultWrong: '剩下的 3 个空就是直三，点在正中间破眼！',
            moves: {
              '4,0': {
                solved: true,
                feedback: '教科书级的两步杀棋！先扳缩小眼位，再点杀直三，白棋束手就擒！',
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
    title: '方四生死大判断',
    tag: '方四必死',
    difficulty: 3,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先杀白：角落里白棋围着一个 2×2 的正方形空（叫做「方四」）。先判断生死，再落子破眼！',
    hint: '方四里面不管下在哪个点，等白棋挡在对角后，再紧贴着白棋打吃就能破眼！',
    lesson: '四个空排成 2×2 正方形叫做「方四」。记住死活口诀：「方四必死」！就算白棋先走也做不出两只真眼！',
    judgment: {
      question: '仔细观察左上角 2×2 正方形的「方四」白棋，它能做出两只真眼活棋吗？',
      options: [
        '有 4 个空很大呀，白棋肯定能活！',
        '活不了！「方四」是著名的死棋形状，黑棋点进去怎么走白棋都只能做一只眼',
      ],
      correctIndex: 1,
      correctFeedback: '答对啦！「方四必死」是围棋里超重要的规律！现在亲自下进去验证一下吧！',
      wrongFeedback: '看起来有 4 个空，但它们挤成了一个小方块，试试想想不管白棋下哪格，能不能隔开两只独立的眼？',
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
      defaultWrong: '直接在左上角 2×2 的方四空位里点进去破眼吧！',
      moves: {
        '1,1': {
          feedback: '点入方四！看看白棋怎么挣扎！',
          reply: [0, 0],
          replyMessage: '白棋占了左上角企图做眼，再往旁边一点把眼连成一片，白棋就死啦！',
          next: {
            hint: '下在剩下的任意一个空点，就能把白棋叫吃、彻底破掉两眼！',
            defaultWrong: '点在方四里剩下的两个空点之一！',
            moves: {
              '1,0': { solved: true, feedback: '看吧！白棋就算提掉黑子也只剩一只眼，「方四必死」验证成功！' },
              '0,1': { solved: true, feedback: '看吧！白棋就算提掉黑子也只剩一只眼，「方四必死」验证成功！' },
            },
          },
        },
        '0,0': {
          feedback: '点入方四！看看白棋怎么挣扎！',
          reply: [1, 1],
          replyMessage: '白棋占了对角，快点入旁边的空点破眼！',
          next: {
            hint: '下在方四剩下的任意一个空点！',
            defaultWrong: '点在方四里剩下的空点之一！',
            moves: {
              '1,0': { solved: true, feedback: '看吧！白棋无论怎么挣扎都做不出两只眼，「方四必死」验证成功！' },
              '0,1': { solved: true, feedback: '看吧！白棋无论怎么挣扎都做不出两只眼，「方四必死」验证成功！' },
            },
          },
        },
        '1,0': {
          feedback: '点入方四！看看白棋怎么挣扎！',
          reply: [0, 1],
          replyMessage: '白棋占了对角，快点入旁边的空点彻底破眼！',
          next: {
            hint: '下在方四剩下的任意一个空点！',
            defaultWrong: '点在方四里剩下的空点之一！',
            moves: {
              '0,0': { solved: true, feedback: '验证成功！方四最多只能做一只眼，白棋必死！' },
              '1,1': { solved: true, feedback: '验证成功！方四最多只能做一只眼，白棋必死！' },
            },
          },
        },
        '0,1': {
          feedback: '点入方四！看看白棋怎么挣扎！',
          reply: [1, 0],
          replyMessage: '白棋占了对角，快点入旁边的空点彻底破眼！',
          next: {
            hint: '下在方四剩下的任意一个空点！',
            defaultWrong: '点在方四里剩下的空点之一！',
            moves: {
              '0,0': { solved: true, feedback: '验证成功！方四最多只能做一只眼，白棋必死！' },
              '1,1': { solved: true, feedback: '验证成功！方四最多只能做一只眼，白棋必死！' },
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
    title: '刀把五点杀：唯一急所',
    tag: '刀把五',
    difficulty: 4,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先杀白：白棋围出像小菜刀一样的 5 个空（叫做「刀把五」），找出唯一急所一招破眼！',
    hint: '数一数这 5 个空点，哪一个空点上下左右挨着最多（3个）空点？那就是刀把五的唯一急所！',
    lesson: '「刀把五」虽然有 5 个空，但只有一个核心急所（连接刀身和刀把的那个点）：黑先点中它，白棋就死！',
    judgment: {
      question: '这个像小菜刀一样的「刀把五」白棋，黑棋先走能杀掉它吗？',
      options: [
        '有 5 个空太大了，黑棋杀不掉',
        '能杀掉！找准刀把和刀身交界的唯一急所就能点杀白棋',
      ],
      correctIndex: 1,
      correctFeedback: '眼光太毒辣啦！快找出刀把五唯一连接着 3 个空点的急所吧！',
      wrongFeedback: '别被 5 个空吓到！如果点中「刀把」和「刀身」的交界点，白棋就没法分成两只真眼哦！',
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
        '3,1': '哎呀，点在下面后，白棋占住正上方那个刀把交界点就能做出两只眼活棋哦！',
        '2,1': '点在左下角，白棋抢占上面中间的交界点就活啦！',
        '2,0': '点在左边，白棋占住上面中间就能分出两只眼哦！',
        '4,0': '点在刀把尖端，白棋马上能用剩下的 2×2？不对，白棋占中间就活啦！',
      },
      defaultWrong: '找找第一线正中间那个同时挨着左边、右边和下边三个空点的急所！',
      moves: {
        '3,0': {
          solved: true,
          feedback: '太精准啦！点中「刀把五」唯一急所，白棋彻底失去两眼活棋的可能！',
        },
      },
    },
  },
  {
    id: '4-5',
    chapterId: 'ch4',
    code: '4-5',
    title: '梅花五点杀：直击花心',
    tag: '梅花五',
    difficulty: 4,
    size: 7,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先杀白：白棋在棋盘中央围出一朵五瓣小梅花（叫做「梅花五」），点中哪里能一招制胜？',
    hint: '梅花有四个花瓣和一个花心，如果让白棋占了花心就会变出四只眼，快抢先点中花心！',
    lesson: '十字形的五个空叫「梅花五」（花五）。它的生死完全由正中央的「花心」决定：白占花心出四眼，黑点花心全盘死！',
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
        '3,1': '点在花瓣上没用哦，白棋一占花心就变出三只眼活棋啦！',
        '2,2': '点在花瓣上没用哦，白棋一占花心就活棋啦！',
        '4,2': '点在花瓣上没用哦，白棋一占花心就活棋啦！',
        '3,3': '点在花瓣上没用哦，白棋一占花心就活棋啦！',
      },
      defaultWrong: '瞄准小梅花最正中央的「花心」落子！',
      moves: {
        '3,2': {
          solved: true,
          feedback: '正中花心！四片花瓣全被粘死，梅花五被完美点杀！',
        },
      },
    },
  },

  // ================= CHAPTER 5: 进阶死活与手筋大挑战 =================
  {
    id: '5-1',
    chapterId: 'ch5',
    code: '5-1',
    title: '生死判断：直四被点怎么办？',
    tag: '直四绝活',
    difficulty: 3,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '黑先做活：白棋气势汹汹地点进了黑棋的「直四」眼位！先判断黑棋还能不能活，再走出来！',
    hint: '「直四」有两个做眼要点，白棋点了一个，黑棋占住它旁边另一个要点就能分成两只真眼！',
    lesson: '记住对比规律：「直三」看先手，「方四」必死，「直四」则是净活！因为直四有两个要点，白点其一、黑占其二，稳稳两眼活棋！',
    judgment: {
      question: '白棋刚刚点进了黑棋的「直四」眼位，这块黑棋还能活吗？',
      options: [
        '完了，被白棋点进眼位已经死了',
        '稳稳能活！「直四」有两个要点，白点一个，黑占另一个就做出两只真眼！',
      ],
      correctIndex: 1,
      correctFeedback: '太棒的死活判断力！快占住直四的另一个要点，气死这颗闯进来的白子！',
      wrongFeedback: '别慌张！「直四」比「直三」多 1 个空，就算白棋先点进来，黑棋还有另一个要点能把眼一分为二哦！',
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
        '3,0': '贴在左边的话，白棋占住右边中间就能破坏第二只眼哦！要占右边那个中间要点！',
        '6,0': '缩在最右边，白棋往它左边一点，黑棋就只剩一只眼啦！',
      },
      defaultWrong: '在白子右边隔出两只真眼：占住紧挨着白子右侧的要点！',
      moves: {
        '5,0': {
          solved: true,
          feedback: '稳稳活棋！左右分成两只真眼，闯进来的白子完全成了废子！',
        },
      },
    },
  },
  {
    id: '5-2',
    chapterId: 'ch5',
    code: '5-2',
    title: '楔入破眼：真眼变假眼',
    tag: '破眼手筋',
    difficulty: 4,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先杀白：白棋左上角看似有两只眼，其实右边藏着破绽！先判断再找出破眼手筋！',
    hint: '右边三颗白子只有 2 口气，从下面虎口楔进去叫吃，逼白棋自己填掉自己的眼！',
    lesson: '看似有两只眼时，千万别放弃！仔细检查白棋有没有气紧的断点，打吃逼迫对方「自填真眼」是最帅的破眼手筋！',
    judgment: {
      question: '看看左上角白棋，它看似有两只眼，黑先能杀掉它吗？',
      options: [
        '杀不掉了，白棋已经做出两只真眼',
        '能杀！右边三颗白子气很紧，黑棋从下方楔入打吃就能逼白棋自填真眼！',
      ],
      correctIndex: 1,
      correctFeedback: '大师级洞察力！快从下面楔进去，看看白棋怎么被迫填掉自己的眼！',
      wrongFeedback: '仔细数数右边三颗白子（像个小拐角）的气，它们好像和左边的白棋还没连稳哦！',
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
      defaultWrong: '找找右边白棋下方那个露出的虎口缺口，楔进去叫吃它们！',
      moves: {
        '3,1': {
          feedback: '犀利一「楔」！右边三颗白子只剩 1 口气啦！',
          reply: [2, 0],
          replyMessage: '白棋无奈连接，却亲手填掉了自己的第二只眼！',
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
    title: '接不归：连上就全灭',
    tag: '接不归手筋',
    difficulty: 4,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: true,
    prompt: '黑先吃白：先判断这块留着虎口的白棋能不能吃掉，再用「接不归」把它全部收入囊中！',
    hint: '白棋里面正中央暂时不能直接进（没气），试试从上面或下面外侧紧气叫吃！',
    lesson: '当对方两块棋如果连接在一起反而变成只剩 1 口气被全吃时，就叫做「接不归」——连上也回不来啦！',
    judgment: {
      question: '白棋被团团围住但中间还有虎口，黑先能把这 6 颗白子全部吃掉吗？',
      options: [
        '吃不掉，白棋连上就能活',
        '能全吃！从外侧紧气逼白棋连接，连上反而只剩一口气（「接不归」）！',
      ],
      correctIndex: 1,
      correctFeedback: '太厉害啦！快从外侧紧气，表演一招漂亮的「接不归」！',
      wrongFeedback: '想想看：如果白棋被迫把中间虎口连上，整块大白棋还剩几口气呢？',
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
      defaultWrong: '从右边那颗白子的上方或下方紧气，逼迫白棋走入接不归！',
      moves: {
        '4,0': {
          feedback: '精妙紧气！看看白棋敢不敢连接！',
          reply: [3, 1],
          replyMessage: '白棋硬着头皮连上了虎口，结果 7 颗白子总共只剩最后 1 口气！快全吃！',
          next: {
            hint: '堵住白棋下面最后一口气，7 颗白子一网打尽！',
            defaultWrong: '找找整块 7 颗白子剩下唯一的一口气！',
            moves: {
              '4,2': {
                solved: true,
                feedback: '畅快淋漓！完美「接不归」，一口气吃掉 7 颗白子！',
              },
            },
          },
        },
        '4,2': {
          feedback: '精妙紧气！看看白棋敢不敢连接！',
          reply: [3, 1],
          replyMessage: '白棋硬着头皮连上了虎口，结果 7 颗白子总共只剩最后 1 口气！快全吃！',
          next: {
            hint: '堵住白棋最上面最后一口气，7 颗白子一网打尽！',
            defaultWrong: '找找整块 7 颗白子剩下唯一的一口气！',
            moves: {
              '4,0': {
                solved: true,
                feedback: '畅快淋漓！完美「接不归」，一口气吃掉 7 颗白子！',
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
    title: '终极挑战：角落刀把五做活',
    tag: '综合死活',
    difficulty: 5,
    size: 9,
    playerColor: BLACK,
    defaultShowLiberties: false,
    prompt: '终极关（黑先做活）：黑棋在角落围出一个「刀把五」。先判断生死，再两步击退白棋反扑，稳稳做活！',
    hint: '记住 4-4 学过的「刀把五」急所！先抢占第一线连接刀把和刀身的那个要点！',
    lesson: '恭喜通关全部 24 关！你已经掌握了提子、五大吃子绝招、真假眼与经典死活形（直三、曲三、丁四、方四、直四、刀把五、梅花五），现在可以去双人对弈大显身手啦！',
    judgment: {
      question: '终极判断：黑棋在左上角围出「刀把五」，黑先走能活吗？',
      options: [
        '不能活，刀把五是死棋',
        '能活！只要黑棋抢先占住刀把五的唯一急所，白棋冲进来也能提掉它做出真眼！',
      ],
      correctIndex: 1,
      correctFeedback: '王者级判断！刀把五谁先抢到急所谁赢！快走第一步抢占急所吧！',
      wrongFeedback: '回想一下 4-4 的「刀把五」：当时是黑先杀白，现在换成黑棋自己先走，抢占那个急所就能活棋哦！',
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
        '1,1': '下在这里的话，白棋占住正上方第一线的刀把急所，黑棋就活不了啦！',
        '0,1': '白棋抢占上面第一线的急所，黑棋就死了！',
        '0,0': '缩在角上会让白棋抢占刀把五急所哦！',
        '2,0': '先占刀把尖端的话，白棋占住急所就能把左边变成方四杀掉你！',
      },
      defaultWrong: '找找第一线上那个连接着 3 个空点的「刀把五」唯一急所！',
      moves: {
        '1,0': {
          feedback: '抢占急所！右边已经稳稳做出第一只真眼！',
          reply: [1, 1],
          replyMessage: '白棋不甘心，冲进来想破掉你的第二只眼，快把它提掉！',
          next: {
            hint: '闯进来的这颗白子只剩左边 1 口气，提掉它就变出三只真眼啦！',
            defaultWrong: '快堵住闯进来的白子左边唯一的一口气提掉它！',
            moves: {
              '0,1': {
                solved: true,
                feedback: '终极通关！！提掉白子瞬间变出三只真眼，你是真正的围棋小大师！',
              },
            },
          },
        },
      },
    },
  },
];

export function getLevelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[0];
}

export function getLevelsByChapter(chapterId) {
  return LEVELS.filter((l) => l.chapterId === chapterId);
}
