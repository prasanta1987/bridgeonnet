import React from 'react';

const SUIT_NAMES = {
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs'
};

const RANK_NAMES = {
  A: 'Ace',
  K: 'King',
  Q: 'Queen',
  J: 'Jack'
};

export function getCardAriaLabel(card, { isHearts = false, playable = false, selected = false, allowSelect = false } = {}) {
  if (!card) return 'Playing card';
  const rankName = RANK_NAMES[card.rank] || card.rank;
  const suitName = SUIT_NAMES[card.suit] || card.suit;
  const tags = [];
  if (isHearts && card.suit === 'S' && card.rank === 'Q') {
    tags.push('13 penalty points');
  } else if (isHearts && card.suit === 'H') {
    tags.push('1 penalty point');
  }
  if (selected) tags.push('selected to pass');
  else if (allowSelect) tags.push('tap to select for pass');
  else if (playable) tags.push('playable');
  return `${rankName} of ${suitName}${tags.length ? ` (${tags.join(', ')})` : ''}`;
}

/**
 * Crisp inline SVG playing-card suit pip (identical baseline & shape on Android, iOS, macOS, Windows).
 */
export default function SuitIcon({ suit, className = '', style }) {
  if (suit === 'S') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={`inline-block align-middle ${className}`}
        style={{ width: '1em', height: '1em', ...style }}
      >
        <path d="M12 2.2C9.6 5.6 3.5 9.8 3.5 14.3c0 2.7 2 4.6 4.6 4.6 1.4 0 2.7-.6 3.5-1.6-.2 1.8-.9 3.3-2.1 4.5h5c-1.2-1.2-1.9-2.7-2.1-4.5.8 1 2.1 1.6 3.5 1.6 2.6 0 4.6-1.9 4.6-4.6C20.5 9.8 14.4 5.6 12 2.2z" />
      </svg>
    );
  }
  if (suit === 'H') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={`inline-block align-middle ${className}`}
        style={{ width: '1em', height: '1em', ...style }}
      >
        <path d="M12 20.8c-.4 0-.8-.2-1.1-.4C7.2 17.2 3 13.7 3 9.2 3 6.3 5.2 4 8 4c1.7 0 3.2.8 4 2.1C12.8 4.8 14.3 4 16 4c2.8 0 5 2.3 5 5.2 0 4.5-4.2 8-7.9 11.2-.3.2-.7.4-1.1.4z" />
      </svg>
    );
  }
  if (suit === 'D') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={`inline-block align-middle ${className}`}
        style={{ width: '1em', height: '1em', ...style }}
      >
        <path d="M12 2.2L20 12l-8 9.8L4 12 12 2.2z" />
      </svg>
    );
  }
  if (suit === 'C') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={`inline-block align-middle ${className}`}
        style={{ width: '1em', height: '1em', ...style }}
      >
        <path d="M12 2.8a4.1 4.1 0 0 0-3.7 5.8A4.2 4.2 0 1 0 9.6 16c.7 0 1.4-.2 2-.6-.2 2.3-.9 4-2.1 5.4h5c-1.2-1.4-1.9-3.1-2.1-5.4.6.4 1.3.6 2 .6a4.2 4.2 0 1 0 1.3-7.4A4.1 4.1 0 0 0 12 2.8z" />
      </svg>
    );
  }
  return <span className={className} style={style}>{suit}</span>;
}
