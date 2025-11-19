const {
  buildDeck,
  baseRoomState,
  canPlayCard,
  colors,
} = require('../server');

describe('UNO engine helpers', () => {
  test('buildDeck creates 108 cards with correct distribution', () => {
    const deck = buildDeck();
    expect(deck).toHaveLength(108);

    colors.forEach((color) => {
      const colorCards = deck.filter((card) => card.color === color);
      expect(colorCards).toHaveLength(25); // 1 zero + 2*(1-9) + 2*(3 specials)
      const zeroCards = colorCards.filter((card) => card.value === '0');
      expect(zeroCards).toHaveLength(1);
    });

    const wilds = deck.filter((card) => card.type === 'wild');
    const wild4s = deck.filter((card) => card.type === 'wild4');
    expect(wilds).toHaveLength(4);
    expect(wild4s).toHaveLength(4);
  });

  test('wild draw four is only playable without matching color', () => {
    const room = baseRoomState('test');
    room.started = true;
    room.discard.push({ color: 'red', value: '5', type: 'number' });
    room.activeColor = 'red';

    const player = {
      hand: [
        { color: 'wild', value: 'wild4', type: 'wild4' },
        { color: 'red', value: '9', type: 'number' },
      ],
    };

    expect(canPlayCard(player.hand[0], room, player)).toBe(false);

    player.hand.splice(1, 1);
    expect(canPlayCard(player.hand[0], room, player)).toBe(true);
  });
});

