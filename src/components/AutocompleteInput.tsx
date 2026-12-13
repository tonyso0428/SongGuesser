import { useMemo, useState } from 'react';
import type { Song } from '../../shared/types';
import { searchSongs, type SearchIndexEntry } from '../../shared/search';

interface AutocompleteInputProps {
  searchIndex: SearchIndexEntry[];
  disabled?: boolean;
  placeholder?: string;
  feedback?: string | null;
  onSubmitSong: (song: Song) => void;
  onGiveUp?: () => void;
}

export function AutocompleteInput({
  searchIndex,
  disabled,
  placeholder = '輸入日文歌名、羅馬音、繁中譯名或歌手名…',
  feedback,
  onSubmitSong,
  onGiveUp,
}: AutocompleteInputProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const candidates = useMemo(() => searchSongs(searchIndex, query, 8), [searchIndex, query]);

  const handleSelect = (song: Song) => {
    if (disabled) return;
    onSubmitSong(song);
    setQuery('');
    setActiveIndex(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (candidates.length > 0) {
        setActiveIndex((prev) => (prev + 1) % candidates.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (candidates.length > 0) {
        setActiveIndex((prev) => (prev - 1 + candidates.length) % candidates.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = candidates[activeIndex] ?? candidates[0];
      if (target) {
        handleSelect(target);
      }
    }
  };

  return (
    <div className="autocomplete-box">
      <div className="autocomplete-input-row">
        <input
          type="text"
          className="text-input"
          value={query}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
        />
        {onGiveUp && (
          <button
            type="button"
            className="btn-secondary"
            disabled={disabled}
            onClick={onGiveUp}
          >
            不知道
          </button>
        )}
      </div>

      {feedback && <div className="typing-feedback">{feedback}</div>}

      {!disabled && query.trim().length > 0 && (
        <div className="autocomplete-dropdown" role="listbox">
          {candidates.length === 0 ? (
            <div className="autocomplete-empty">
              找不到相符曲目，試試羅馬音、中文譯名或歌手名
            </div>
          ) : (
            candidates.map((song, idx) => (
              <button
                key={song.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`autocomplete-item ${idx === activeIndex ? 'active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleSelect(song)}
              >
                <div className="ac-title">
                  <span>{song.titleJa}</span>
                  {song.titleZh && song.titleZh !== song.titleJa && (
                    <span className="ac-zh">（{song.titleZh}）</span>
                  )}
                </div>
                <div className="ac-meta">
                  {song.artistJa} · {song.year}
                  {song.workTitleZh ? ` · 《${song.workTitleZh}》` : ''}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
