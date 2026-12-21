import React, { useState } from 'react';
import {
  Check,
  Download,
  Folder,
  Layers,
  Mic,
  Package,
  Pencil,
  Plus,
  Radio,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { Category, SoundItem } from '../types/soundpad';

interface SidebarProps {
  categories: Category[];
  sounds: SoundItem[];
  selectedCategory: string;
  selectedTags: string[];
  tagSummary: Array<{ tag: string; count: number }>;
  onSelectCategory: (categoryId: string) => void;
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  onCreateCategory: (name: string) => void;
  onRenameCategory: (id: string, name: string) => void;
  onDeleteCategory: (id: string) => void;
  onDropSoundToCategory: (soundId: string, categoryId: string) => void;
  onOpenPackModal: () => void;
  onOpenMicModal: () => void;
  onOpenDesktopModal: () => void;
  availableUpdateVersion?: string | null;
  onOpenUpdates?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  categories,
  sounds,
  selectedCategory,
  selectedTags,
  tagSummary,
  onSelectCategory,
  onToggleTag,
  onClearTags,
  onCreateCategory,
  onRenameCategory,
  onDeleteCategory,
  onDropSoundToCategory,
  onOpenPackModal,
  onOpenMicModal,
  onOpenDesktopModal,
  availableUpdateVersion,
  onOpenUpdates,
}) => {
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);

  const [logoFailed, setLogoFailed] = useState(false);
  const favoriteCount = sounds.filter((s) => s.favorite).length;

  const submitNewCategory = () => {
    const clean = newCategoryName.trim();
    if (clean) {
      onCreateCategory(clean);
    }
    setNewCategoryName('');
    setAddingCategory(false);
  };

  const submitRename = () => {
    if (editingCategoryId && editingName.trim()) {
      onRenameCategory(editingCategoryId, editingName.trim());
    }
    setEditingCategoryId(null);
    setEditingName('');
  };

  return (
    <aside
      className="w-60 shrink-0 border-r flex flex-col h-full select-none"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Brand Lockup */}
      <div
        className="h-14 px-4 flex items-center gap-2.5 border-b shrink-0"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {!logoFailed ? (
          <img
            src="/src/assets/images/cuepad_minimal_logo_1797894754819.jpg"
            alt="CuePad logo"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className="w-7 h-7 rounded-md object-cover shrink-0 border"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        ) : (
          <div
            className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center font-mono text-xs font-bold"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-fg)',
            }}
            aria-hidden="true"
          >
            CP
          </div>
        )}
        <span className="text-base font-bold tracking-tight whitespace-nowrap">CuePad</span>
      </div>

      {/* Scrollable Navigation: Library, Categories, Tags */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Library Section */}
        <nav aria-label="Library views" className="space-y-0.5">
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className="w-full h-8 px-2.5 rounded-lg text-xs font-medium flex items-center justify-between transition-colors"
            style={{
              backgroundColor: selectedCategory === 'all' ? 'var(--bg-elevated)' : 'transparent',
              color: selectedCategory === 'all' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2 truncate">
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">All Sounds</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {sounds.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectCategory('favorites')}
            className="w-full h-8 px-2.5 rounded-lg text-xs font-medium flex items-center justify-between transition-colors"
            style={{
              backgroundColor:
                selectedCategory === 'favorites' ? 'var(--bg-elevated)' : 'transparent',
              color:
                selectedCategory === 'favorites' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2 truncate">
              <Star className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Favorites</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {favoriteCount}
            </span>
          </button>
        </nav>

        {/* Custom Categories */}
        <section aria-label="Categories" className="space-y-1.5">
          <div className="px-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Categories
            </span>
            <button
              type="button"
              onClick={() => setAddingCategory(true)}
              className="w-6 h-6 rounded flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
              aria-label="New category"
              title="Add category"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {addingCategory && (
            <div className="px-1.5 flex items-center gap-1">
              <input
                type="text"
                autoFocus
                placeholder="Category name"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitNewCategory();
                  if (e.key === 'Escape') {
                    setAddingCategory(false);
                    setNewCategoryName('');
                  }
                }}
                className="flex-1 min-w-0 h-7 px-2 text-xs rounded-md border outline-none focus:border-[var(--accent-primary)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={submitNewCategory}
                className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--accent-playing)' }}
                aria-label="Confirm category"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="space-y-0.5">
            {categories.map((cat) => {
              const count = sounds.filter((s) => s.categoryId === cat.id).length;
              const isSelected = selectedCategory === cat.id;
              const isDropTarget = dragOverCatId === cat.id;

              if (editingCategoryId === cat.id) {
                return (
                  <div key={cat.id} className="px-1.5 flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitRename();
                        if (e.key === 'Escape') setEditingCategoryId(null);
                      }}
                      className="flex-1 min-w-0 h-7 px-2 text-xs rounded-md border outline-none focus:border-[var(--accent-primary)]"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={submitRename}
                      className="w-6 h-6 rounded flex items-center justify-center"
                      style={{ color: 'var(--accent-playing)' }}
                      aria-label="Save rename"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCategoryId(null)}
                      className="w-6 h-6 rounded flex items-center justify-center"
                      style={{ color: 'var(--text-muted)' }}
                      aria-label="Cancel rename"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={cat.id}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('text/cuepad-sound-id')) {
                      e.preventDefault();
                      setDragOverCatId(cat.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverCatId === cat.id) setDragOverCatId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverCatId(null);
                    const soundId = e.dataTransfer.getData('text/cuepad-sound-id');
                    if (soundId) {
                      onDropSoundToCategory(soundId, cat.id);
                    }
                  }}
                  className="group relative flex items-center rounded-lg border transition-colors"
                  style={{
                    backgroundColor: isDropTarget
                      ? 'var(--accent-soft)'
                      : isSelected
                      ? 'var(--bg-elevated)'
                      : 'transparent',
                    borderColor: isDropTarget ? 'var(--accent-primary)' : 'transparent',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectCategory(cat.id)}
                    className="flex-1 min-w-0 h-8 px-2.5 text-xs font-medium flex items-center justify-between gap-2"
                    style={{
                      color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Folder className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span
                      className="font-mono text-[11px] tabular-nums group-hover:hidden"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {count}
                    </span>
                  </button>

                  {/* Hover rename/delete controls */}
                  <div className="hidden group-hover:flex items-center pr-1.5 gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategoryId(cat.id);
                        setEditingName(cat.name);
                      }}
                      className="w-6 h-6 rounded flex items-center justify-center hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                      title="Rename category"
                      aria-label={`Rename ${cat.name}`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(cat.id)}
                        className="w-6 h-6 rounded flex items-center justify-center hover:bg-[var(--accent-danger-soft)]"
                        style={{ color: 'var(--accent-danger)' }}
                        title="Delete category"
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Tag Filters */}
        {tagSummary.length > 0 && (
          <section aria-label="Filter by tags" className="space-y-1.5">
            <div className="px-2.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                <Tag className="w-3 h-3" />
                Tags
              </span>
              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={onClearTags}
                  className="text-[11px] hover:underline"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="px-1.5 flex flex-wrap gap-1">
              {tagSummary.map(({ tag, count }) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onToggleTag(tag)}
                    className="h-6 px-2 rounded-md text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span>#{tag}</span>
                    <span className="font-mono text-[10px] opacity-65 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Bottom Workspace Utilities */}
      <div
        className="p-3 border-t space-y-1 shrink-0"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          type="button"
          onClick={onOpenMicModal}
          className="w-full h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Mic className="w-3.5 h-3.5 shrink-0" />
          <span>Record Voice Clip</span>
        </button>

        <button
          type="button"
          onClick={onOpenPackModal}
          className="w-full h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Package className="w-3.5 h-3.5 shrink-0" />
          <span>Import / Export Packs</span>
        </button>

        <button
          type="button"
          onClick={onOpenDesktopModal}
          className="w-full h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Radio className="w-3.5 h-3.5 shrink-0" />
          <span>Global Hotkeys & Audio</span>
        </button>

        {availableUpdateVersion && onOpenUpdates && (
          <button
            type="button"
            onClick={onOpenUpdates}
            className="w-full h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Update v{availableUpdateVersion}</span>
          </button>
        )}
      </div>
    </aside>
  );
};
