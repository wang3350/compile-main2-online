/* 译世界2 / Compile: Main 2 —— 卡牌与协议数据
 * 数据来源：官方规则书（rulespal.com/compile-main-2/rulebook）、
 * 社区卡牌数据库（phaufe.github.io/compile）、集石《译世界2》条目。
 * 中文译文由本程序整理，供双人线上对战使用。
 */

const PROTOCOLS = {
  Chaos: {
    zh: '混沌', en: 'Chaos', icon: '🌀', color: '#8b5cf6', ink: '#f5f0ff',
    tagZh: '不可预测，小心。', tagEn: 'Unpredictable, beware.'
  },
  Clarity: {
    zh: '明晰', en: 'Clarity', icon: '👁', color: '#22a7f0', ink: '#eaf8ff',
    tagZh: '我看得清自己的路。', tagEn: 'I can see my path clearly.'
  },
  Corruption: {
    zh: '腐化', en: 'Corruption', icon: '🦠', color: '#7ea832', ink: '#f6ffe8',
    tagZh: '一颗烂苹果坏一筐。', tagEn: 'One bad apple spoils the bunch.'
  },
  Courage: {
    zh: '勇气', en: 'Courage', icon: '🛡', color: '#f08c1e', ink: '#fff6e6',
    tagZh: '逆境中的一团烈焰。', tagEn: 'A blaze in the face of adversity.'
  },
  Fear: {
    zh: '恐惧', en: 'Fear', icon: '🕷', color: '#5b6b7c', ink: '#eef4f8',
    tagZh: '快逃。', tagEn: 'Run away.'
  },
  Ice: {
    zh: '坚冰', en: 'Ice', icon: '❄', color: '#4fb9cc', ink: '#eafcff',
    tagZh: '冰冷、坚固、滑不留手。', tagEn: 'Cold, strong, and slick.'
  },
  Luck: {
    zh: '幸运', en: 'Luck', icon: '🎲', color: '#d9a300', ink: '#fffbe6',
    tagZh: '掷骰子吧。', tagEn: 'Roll the dice.'
  },
  Mirror: {
    zh: '镜像', en: 'Mirror', icon: '🪞', color: '#8792a8', ink: '#f2f5fb',
    tagZh: '真相的倒影。', tagEn: 'A reflection of the truth.'
  },
  Peace: {
    zh: '和平', en: 'Peace', icon: '🕊', color: '#4f9e6a', ink: '#effaf1',
    tagZh: '能安宁一刻便是一刻。', tagEn: 'Respite and solace as long as we can.'
  },
  Smoke: {
    zh: '烟雾', en: 'Smoke', icon: '💨', color: '#6b7280', ink: '#f4f6f8',
    tagZh: '一层遮蔽视线的幕布。', tagEn: 'A blanket of obfuscation.'
  },
  Time: {
    zh: '时间', en: 'Time', icon: '⏳', color: '#d94f8a', ink: '#fff0f6',
    tagZh: '从未来回到过去。', tagEn: 'Forward to the past.'
  },
  War: {
    zh: '战争', en: 'War', icon: '⚔', color: '#c9302c', ink: '#fff1f0',
    tagZh: '战火燎原，但为了什么？', tagEn: 'Raging conflict, but to what end?'
  }
};

/* 选择器说明：
 * side: 'self' | 'opp' | 'any'（相对当前行动者）
 * face: 'up' | 'down' | 'any'
 * covered: true | false | 'any'
 * line: 'this' | 'any' | 0|1|2
 * count: 数量（默认 1），optional: 是否可以选择不选
 * where: (card, line, ownerAbs) => boolean 额外条件
 */

const cards = [];
const C = (p, v, o) => cards.push(Object.assign({ p, v, key: p + '-' + v }, o));

/* ───────────────── 混沌 Chaos ───────────────── */
C('Chaos', 0, {
  m: { en: 'In each line, flip 1 covered card.', zh: '每条链路各翻面 1 张被遮盖的牌。' },
  b: { en: 'Start: Draw the top card of your opponent’s deck. Your opponent draws the top card of your deck.',
       zh: '起始：抽对手牌库顶 1 张牌；对手抽你牌库顶 1 张牌。' },
  play: [['flipEachLineCovered']],
  start: [['drawOpp', 1], ['oppDrawsMine', 1]]
});
C('Chaos', 1, {
  m: { en: 'Rearrange your protocols. Rearrange your opponent’s protocols.',
       zh: '重排你的协议牌。重排对手的协议牌。' },
  play: [['rearrange', 'self'], ['rearrange', 'opp']]
});
C('Chaos', 2, {
  m: { en: 'Shift 1 of your covered cards.', zh: '移动你 1 张被遮盖的牌。' },
  play: [['shift', { side: 'self', covered: true, face: 'any' }]]
});
C('Chaos', 3, {
  b: { en: 'This card may be played without matching protocols.', zh: '此牌可以不匹配协议直接打出。' },
  flags: { anyLine: true }
});
C('Chaos', 4, {
  b: { en: 'End: Discard your hand. Draw that many cards.', zh: '结束：弃掉你的手牌，然后抽等量的牌。' },
  end: [['discardHandThenDraw']]
});
C('Chaos', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

/* ───────────────── 明晰 Clarity ───────────────── */
C('Clarity', 0, {
  t: { en: 'Your total value in this line is increased by 1 for each card in your hand.',
       zh: '此链路你的总点数，每有 1 张手牌 +1。' },
  passive: 'clarity0'
});
C('Clarity', 1, {
  t: { en: 'Start: Reveal the top card of your deck. You may discard the top card of your deck.',
       zh: '起始：展示你牌库顶的牌。你可以弃掉你牌库顶的牌。' },
  m: { en: 'Your opponent reveals their hand.', zh: '对手展示其手牌。' },
  b: { en: 'When this card would be covered: First, draw 3 cards.',
       zh: '当此牌将被遮盖时：先抽 3 张牌。' },
  start: [['revealTopDeck', 1], ['may', [['discardTopDeck', 1]]]],
  play: [['revealHand', 'opp']],
  cover: [['draw', 3]]
});
C('Clarity', 2, {
  m: { en: 'Reveal your deck. Draw 1 card with a value of 1 revealed this way. Shuffle your deck. Play 1 card with a value of 1.',
       zh: '展示你的牌库。从中抽 1 张点数为 1 的牌。洗牌。打出 1 张点数为 1 的牌。' },
  play: [['revealDeck'], ['drawValue', 1], ['shuffleDeck'], ['mayPlayValue', 1]]
});
C('Clarity', 3, {
  m: { en: 'Reveal your deck. Draw 1 card with a value of 5 revealed this way. Shuffle your deck.',
       zh: '展示你的牌库。从中抽 1 张点数为 5 的牌。洗牌。' },
  play: [['revealDeck'], ['drawValue', 5], ['shuffleDeck']]
});
C('Clarity', 4, {
  m: { en: 'You may shuffle your trash into your deck.', zh: '你可以将弃牌堆洗回牌库。' },
  play: [['may', [['shuffleTrash']]]]
});
C('Clarity', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

/* ───────────────── 腐化 Corruption ───────────────── */
C('Corruption', 0, {
  t: { en: 'Start: Flip 1 face-up covered or uncovered card in this stack other than this card.',
       zh: '起始：翻面本叠中除此牌外的 1 张正面朝上的牌（遮盖或未遮盖）。' },
  b: { en: 'You may play this card in any line on either player’s side.',
       zh: '你可以将此牌打到任意一方的任意链路中。' },
  start: [['flip', { side: 'self', face: 'up', line: 'this', covered: 'any', excludeThis: true }]],
  flags: { anySide: true, anyLine: true }
});
C('Corruption', 1, {
  m: { en: 'Return 1 card.', zh: '归还 1 张牌。' },
  b: { en: 'When a card would be returned to your opponent’s hand: Put that card on top of their deck face-down instead.',
       zh: '当有牌将被归还到对手手牌时：改为将其面朝下置于对手牌库顶。' },
  play: [['return', { side: 'any', face: 'any', covered: false }]],
  passive: 'corruption1'
});
C('Corruption', 2, {
  t: { en: 'After you discard cards: Your opponent discards 1 card.',
       zh: '在你弃牌后：对手弃 1 张牌。' },
  m: { en: 'Draw 1 card. Discard 1 card.', zh: '抽 1 张牌。弃 1 张牌。' },
  play: [['draw', 1], ['discard', 1]],
  trig: [{ on: 'selfDiscard', ops: [['oppDiscard', 1]] }]
});
C('Corruption', 3, {
  m: { en: 'You may flip 1 face-up covered card.', zh: '你可以翻面 1 张正面朝上的被遮盖的牌。' },
  play: [['flip', { side: 'any', face: 'up', covered: true }]]
});
C('Corruption', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});
C('Corruption', 6, {
  t: { en: 'End: Either discard 1 card or delete this card.', zh: '结束：弃 1 张牌，或删除此牌。' },
  end: [['eitherDiscardOrDeleteThis']]
});

/* ───────────────── 勇气 Courage ───────────────── */
C('Courage', 0, {
  t: { en: 'Start: If you have no cards in hand, draw 1 card.', zh: '起始：若你手牌为空，抽 1 张牌。' },
  m: { en: 'Draw 1 card.', zh: '抽 1 张牌。' },
  b: { en: 'End: You may discard 1 card. If you do, your opponent discards 1 card.',
       zh: '结束：你可弃 1 张牌。若如此做，对手弃 1 张牌。' },
  start: [['ifHandEmptyDraw', 1]],
  play: [['draw', 1]],
  end: [['mayDiscardThenOppDiscard']]
});
C('Courage', 1, {
  m: { en: 'Delete 1 of your opponent’s cards in a line where they have a higher total value than you do.',
       zh: '删除对手 1 张位于「对手点数高于你」的链路中的牌。' },
  play: [['delete', { side: 'opp', face: 'any', covered: false, where: 'oppHigherLine' }]]
});
C('Courage', 2, {
  m: { en: 'Draw 1 card.', zh: '抽 1 张牌。' },
  b: { en: 'End: If your opponent has a higher total value than you do in this line, draw 1 card.',
       zh: '结束：若此链路对手点数高于你，抽 1 张牌。' },
  play: [['draw', 1]],
  end: [['ifOppHigherDraw', 1]]
});
C('Courage', 3, {
  b: { en: 'End: You may shift this card to the line where your opponent has their highest total value.',
       zh: '结束：你可以将此牌移动到对手总点数最高的链路。' },
  end: [['mayShiftThisToOppHighest']]
});
C('Courage', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});
C('Courage', 6, {
  t: { en: 'End: If your opponent has a higher value in this line than you do, flip this card.',
       zh: '结束：若此链路对手点数高于你，翻面此牌。' },
  end: [['ifOppHigherFlipThis']]
});

/* ───────────────── 恐惧 Fear ───────────────── */
C('Fear', 0, {
  t: { en: 'During your turn, your opponent’s cards do not have middle commands.',
       zh: '在你的回合中，对手的牌没有中间指令。' },
  m: { en: 'Shift or flip 1 card.', zh: '移动或翻面 1 张牌。' },
  passive: 'fear0',
  play: [['shiftOrFlip', { side: 'any', face: 'any', covered: false }]]
});
C('Fear', 1, {
  m: { en: 'Draw 2 cards. Your opponent discards their hand and draws the amount of cards discarded minus 1.',
       zh: '抽 2 张牌。对手弃掉其手牌，然后抽「弃掉张数 -1」张牌。' },
  play: [['draw', 2], ['oppDiscardHandDrawMinus1']]
});
C('Fear', 2, {
  m: { en: 'Return 1 of your opponent’s cards.', zh: '归还对手 1 张牌。' },
  play: [['return', { side: 'opp', face: 'any', covered: false }]]
});
C('Fear', 3, {
  m: { en: 'Shift 1 of your opponent’s covered or uncovered cards in this line.',
       zh: '移动此链路中对手 1 张被遮盖或未遮盖的牌。' },
  play: [['shift', { side: 'opp', face: 'any', covered: 'any', line: 'this' }]]
});
C('Fear', 4, {
  m: { en: 'Your opponent discards 1 random card.', zh: '对手随机弃 1 张牌。' },
  play: [['oppDiscardRandom', 1]]
});
C('Fear', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

/* ───────────────── 坚冰 Ice ───────────────── */
C('Ice', 1, {
  m: { en: 'You may shift this card.', zh: '你可以移动此牌。' },
  b: { en: 'After your opponent plays a card in this line: Your opponent discards 1 card.',
       zh: '当对手在此链路打出牌后：对手弃 1 张牌。' },
  play: [['mayShiftThis']],
  trig: [{ on: 'oppPlayInThisLine', ops: [['oppDiscard', 1]] }]
});
C('Ice', 2, {
  m: { en: 'Shift 1 other card.', zh: '移动 1 张其他牌。' },
  play: [['shift', { side: 'any', face: 'any', covered: false, excludeThis: true }]]
});
C('Ice', 3, {
  t: { en: 'End: If this card is covered, you may shift it.', zh: '结束：若此牌被遮盖，你可以移动它。' },
  end: [['ifCoveredMayShiftThis']]
});
C('Ice', 4, {
  b: { en: 'This card cannot be flipped.', zh: '此牌不能被翻面。' },
  flags: { noFlip: true }
});
C('Ice', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});
C('Ice', 6, {
  t: { en: 'If you have any cards in your hand, you cannot draw cards.',
       zh: '若你手中有牌，你不能抽牌。' },
  passive: 'ice6'
});

/* ───────────────── 幸运 Luck ───────────────── */
C('Luck', 0, {
  m: { en: 'State a number. Draw 3 cards. Reveal 1 card drawn with the face-up value of your stated number. You may play it.',
       zh: '说出一个数字。抽 3 张牌。展示其中 1 张点数为你所说数字的牌。你可以打出它。' },
  play: [['luckNumber']]
});
C('Luck', 1, {
  m: { en: 'Play the top card of your deck face-down. Flip that card, ignoring its middle commands.',
       zh: '将你牌库顶的牌面朝下打出。翻面该牌，忽略其中间指令。' },
  play: [['luckFlipTopDown', 1]]
});
C('Luck', 2, {
  m: { en: 'Discard the top card of your deck. Draw cards equal to the value of the discarded card.',
       zh: '弃掉你牌库顶的牌。抽等于该牌点数的牌。' },
  play: [['discardTopThenDrawValue']]
});
C('Luck', 3, {
  m: { en: 'State a protocol. Discard the top card of your opponent’s deck. If the discarded card matches the stated protocol, delete 1 card.',
       zh: '说出一个协议。弃掉对手牌库顶的牌。若该牌与你所说的协议相同，删除 1 张牌。' },
  play: [['luckGuessProto']]
});
C('Luck', 4, {
  m: { en: 'Discard the top card of your deck. Delete 1 covered or uncovered card that shares a value with the discarded card.',
       zh: '弃掉你牌库顶的牌。删除 1 张与弃掉牌点数相同的被遮盖或未遮盖的牌。' },
  play: [['luckDeleteSameValue']]
});
C('Luck', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

/* ───────────────── 镜像 Mirror ───────────────── */
C('Mirror', 0, {
  t: { en: 'Your total value in this line is increased by 1 for each of your opponent’s cards in this line.',
       zh: '此链路你的总点数，每有对手在此链路的 1 张牌 +1。' },
  passive: 'mirror0'
});
C('Mirror', 1, {
  b: { en: 'End: You may resolve the middle command of 1 of your opponent’s cards as if it were on this card.',
       zh: '结束：你可以结算对手 1 张牌的中间指令，如同它在此牌上。' },
  end: [['mirrorCopyCommand']]
});
C('Mirror', 2, {
  m: { en: 'Swap all of your cards in one of your stacks with another one of your stacks.',
       zh: '将你一个堆叠中的所有牌与你的另一个堆叠交换。' },
  play: [['swapStacks']]
});
C('Mirror', 3, {
  m: { en: 'Flip 1 of your cards. Flip 1 of your opponent’s cards in the same line.',
       zh: '翻面你的 1 张牌。再翻面同一链路中对手的 1 张牌。' },
  play: [['flip', { side: 'self', face: 'any', covered: false }], ['flipSameLineOpp']]
});
C('Mirror', 4, {
  b: { en: 'After your opponent draws cards: Draw 1 card.', zh: '当对手抽牌后：抽 1 张牌。' },
  trig: [{ on: 'oppDraw', ops: [['draw', 1]] }]
});
C('Mirror', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

/* ───────────────── 和平 Peace ───────────────── */
C('Peace', 1, {
  m: { en: 'Both players discard their hand.', zh: '双方弃掉各自的手牌。' },
  b: { en: 'End: If your hand is empty, draw 1 card.', zh: '结束：若你手牌为空，抽 1 张牌。' },
  play: [['bothDiscardHand']],
  end: [['ifHandEmptyDraw', 1]]
});
C('Peace', 2, {
  m: { en: 'Draw 1 card. Play 1 card face-down.', zh: '抽 1 张牌。面朝下打出 1 张牌。' },
  play: [['draw', 1], ['playDown', 1]]
});
C('Peace', 3, {
  m: { en: 'You may discard 1 card. Flip 1 card that has a value greater than the number of cards in your hand.',
       zh: '你可以弃 1 张牌。翻面 1 张点数大于你手牌数的牌。' },
  play: [['may', [['discard', 1]]], ['flipGreaterThanHand']]
});
C('Peace', 4, {
  b: { en: 'After you discard cards during your opponent’s turn: Draw 1 card.',
       zh: '在对手回合中你弃牌后：抽 1 张牌。' },
  trig: [{ on: 'selfDiscardOnOppTurn', ops: [['draw', 1]] }]
});
C('Peace', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});
C('Peace', 6, {
  m: { en: 'If you have more than 1 card in your hand, flip this card.',
       zh: '若你手牌多于 1 张，翻面此牌。' },
  play: [['ifHandMoreThanFlipThis', 1]]
});

/* ───────────────── 烟雾 Smoke ───────────────── */
C('Smoke', 0, {
  m: { en: 'Play the top card of your deck face-down in each line with a face-down card.',
       zh: '在每条有面朝下牌的链路中，将你牌库顶的牌面朝下打出。' },
  play: [['playTopDownInLinesWithDown']]
});
C('Smoke', 1, {
  m: { en: 'Flip 1 of your cards. You may shift that card.', zh: '翻面你的 1 张牌。你可以移动该牌。' },
  play: [['flip', { side: 'self', face: 'any', covered: 'any' }], ['mayShiftLast']]
});
C('Smoke', 2, {
  t: { en: 'Your total value in this line is increased by 1 for each face-down card in this line.',
       zh: '此链路你的总点数，每有 1 张面朝下的牌 +1。' },
  passive: 'smoke2'
});
C('Smoke', 3, {
  m: { en: 'Play 1 card face-down in a line with a face-down card.',
       zh: '在有面朝下牌的链路中面朝下打出 1 张牌。' },
  play: [['playDownInLineWithDown']]
});
C('Smoke', 4, {
  m: { en: 'Shift 1 covered face-down card.', zh: '移动 1 张被遮盖的面朝下的牌。' },
  play: [['shift', { side: 'any', face: 'down', covered: true }]]
});
C('Smoke', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

/* ───────────────── 时间 Time ───────────────── */
C('Time', 0, {
  m: { en: 'Play 1 card from your trash. Shuffle your trash into your deck.',
       zh: '从你的弃牌堆打出 1 张牌。将你的弃牌堆洗回牌库。' },
  play: [['playFromTrash'], ['shuffleTrash']]
});
C('Time', 1, {
  m: { en: 'Flip 1 covered card. Discard your entire deck.',
       zh: '翻面 1 张被遮盖的牌。弃掉你整个牌库。' },
  play: [['flip', { side: 'any', face: 'any', covered: true }], ['discardDeck']]
});
C('Time', 2, {
  t: { en: 'After you shuffle your deck: Draw 1 card and you may shift this card.',
       zh: '在你洗牌后：抽 1 张牌，并可以移动此牌。' },
  m: { en: 'If there are any cards in your trash, you may shuffle your trash into your deck.',
       zh: '若你的弃牌堆有牌，你可以将其洗回牌库。' },
  play: [['may', [['shuffleTrash']]]],
  trig: [{ on: 'selfShuffle', ops: [['draw', 1], ['mayShiftThis']] }]
});
C('Time', 3, {
  m: { en: 'Reveal 1 card from your trash. Play it face-down in another line.',
       zh: '从弃牌堆展示 1 张牌。将其面朝下打到另一条链路。' },
  play: [['trashToDownOtherLine']]
});
C('Time', 4, {
  m: { en: 'Draw 2 cards. Discard 2 cards.', zh: '抽 2 张牌。弃 2 张牌。' },
  play: [['draw', 2], ['discard', 2]]
});
C('Time', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

/* ───────────────── 战争 War ───────────────── */
C('War', 0, {
  t: { en: 'After you refresh: You may flip this card.', zh: '在你刷新后：你可以翻面此牌。' },
  b: { en: 'After your opponent draws cards: You may delete 1 card.',
       zh: '当对手抽牌后：你可以删除 1 张牌。' },
  trig: [
    { on: 'selfRefresh', ops: [['mayFlipThis']] },
    { on: 'oppDraw', ops: [['may', [['delete', { side: 'any', face: 'any', covered: false }]]]] }
  ]
});
C('War', 1, {
  b: { en: 'After your opponent refreshes: Discard any number of cards. Refresh.',
       zh: '当对手刷新后：弃任意张牌，然后刷新。' },
  trig: [{ on: 'oppRefresh', ops: [['discardAnyThenRefresh']] }]
});
C('War', 2, {
  m: { en: 'Flip 1 card.', zh: '翻面 1 张牌。' },
  b: { en: 'After your opponent compiles: Your opponent discards their hand.',
       zh: '当对手编译后：对手弃掉其手牌。' },
  play: [['flip', { side: 'any', face: 'any', covered: false }]],
  trig: [{ on: 'oppCompile', ops: [['oppDiscardHand']] }]
});
C('War', 3, {
  m: { en: 'Draw 1 card.', zh: '抽 1 张牌。' },
  b: { en: 'After your opponent discards cards: You may play 1 card face-down.',
       zh: '当对手弃牌后：你可以面朝下打出 1 张牌。' },
  play: [['draw', 1]],
  trig: [{ on: 'oppDiscard', ops: [['may', [['playDown', 1]]]] }]
});
C('War', 4, {
  m: { en: 'Your opponent discards 1 card.', zh: '对手弃 1 张牌。' },
  play: [['oppDiscard', 1]]
});
C('War', 5, {
  m: { en: 'You discard 1 card.', zh: '你弃 1 张牌。' },
  play: [['discard', 1]]
});

const CARD_BY_KEY = {};
const BY_PROTOCOL = {};
cards.forEach(c => {
  CARD_BY_KEY[c.key] = c;
  (BY_PROTOCOL[c.p] = BY_PROTOCOL[c.p] || []).push(c);
});

module.exports = { PROTOCOLS, cards, CARD_BY_KEY, BY_PROTOCOL };
