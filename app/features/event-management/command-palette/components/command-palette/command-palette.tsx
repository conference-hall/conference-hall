import { Combobox, ComboboxOptions } from '@headlessui/react';
import { useCallback, useMemo, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';
import { CommandPaletteEmptyState } from './command-palette-empty-state.tsx';
import { CommandPaletteInput } from './command-palette-input.tsx';
import { CommandPaletteItem } from './command-palette-item.tsx';
import { CommandPaletteSection } from './command-palette-section.tsx';

export type CommandPaletteItemData = {
  section: string;
  id: string;
  label: string | ((query: string) => string);
  description?: string | null;
  icon?: React.ComponentType<any>;
  picture?: string | null;
};

type CommandPaletteProps = {
  title: string;
  description: string;
  items: CommandPaletteItemData[];
  loading: boolean;
  closeText?: string;
  onClose: VoidFunction;
  onSearch: (query: string) => Promise<void>;
  onClick: (item: CommandPaletteItemData, query?: string) => void;
  className?: string;
};

type ComboboxValue = CommandPaletteItemData | null;

export function CommandPalette({
  title,
  description,
  items,
  loading,
  closeText,
  onSearch,
  onClose,
  onClick,
}: CommandPaletteProps) {
  const [value] = useState<ComboboxValue>(null);
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const isLoading = loading || typing;

  const debouncedSearch = useDebouncedCallback(async (searchQuery: string) => {
    await onSearch(searchQuery);
    setTyping(false);
  }, 300);

  const itemsBySection = useMemo(() => {
    const sections: Record<string, CommandPaletteItemData[]> = {};
    for (const item of items) {
      if (sections[item.section]) {
        sections[item.section].push(item);
      } else {
        sections[item.section] = [item];
      }
    }
    return sections;
  }, [items]);

  const handleSelect = useCallback(
    (item: CommandPaletteItemData | null) => {
      if (item) {
        onClick(item, query);
        onClose();
      }
    },
    [onClick, query, onClose],
  );

  const handleQueryChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setTyping(true);
      setQuery(value);
      void debouncedSearch(value);
    },
    [debouncedSearch],
  );

  return (
    <Combobox value={value} onChange={handleSelect}>
      <CommandPaletteInput value={query} onChange={handleQueryChange} loading={isLoading} closeText={closeText} />

      <ComboboxOptions
        className="max-h-[28rem] scroll-py-2 scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100 divide-y divide-gray-200 overflow-y-auto border-t border-t-gray-200"
        autoFocus
        static
      >
        {items.length === 0 ? (
          <CommandPaletteEmptyState
            title={title}
            description={description}
            hasQuery={Boolean(query)}
            loading={isLoading}
          />
        ) : (
          Object.keys(itemsBySection).map((section) => {
            const itemsSection = itemsBySection[section];
            return (
              <CommandPaletteSection key={section} title={section} count={itemsSection.length}>
                {itemsSection.map((item) => (
                  <CommandPaletteItem key={item.id} item={item} query={query} />
                ))}
              </CommandPaletteSection>
            );
          })
        )}
      </ComboboxOptions>
    </Combobox>
  );
}
