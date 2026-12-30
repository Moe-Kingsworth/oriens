import { useEffect, useMemo, useState, type DragEvent } from 'react';
import type { ProgrammeItem, ProgrammeItemKind, ServiceType } from '../types';
import { formatDate, formatTime, todayIso } from '../lib/id';
import { parseReference } from '../lib/bible/books';
import { slidesForProgrammeItem } from '../lib/slides/fromProgramme';
import { useAppStore } from '../store/appStore';
import { useBibleStore } from '../store/bibleStore';
import { navigatePrepared, preparePreview, prepareSpeakerPreview } from '../lib/live/previewBridge';
import { usePreviewStore } from '../store/previewStore';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui';
import { Icon, type IconName } from '../components/ui/Icon';
import { useWorkspaceQuickActions } from '../components/layout/QuickActionsContext';
import { PreviewQuickActions } from '../components/presentation/PreviewQuickActions';

const SERVICE_TYPES: { value: ServiceType; label: string }[] = [
  { value: 'sunday', label: 'Sunday Service' },
  { value: 'midweek', label: 'Midweek Service' },
  { value: 'prayer', label: 'Prayer Meeting' },
  { value: 'special', label: 'Special Programme' },
  { value: 'conference', label: 'Conference' },
  { value: 'convention', label: 'Convention' },
  { value: 'custom', label: 'Custom Service Type' },
];

const ITEM_KINDS: { value: ProgrammeItemKind; label: string; icon: IconName }[] = [
  { value: 'section', label: 'Service section', icon: 'list' },
  { value: 'hymn', label: 'Hymn', icon: 'music' },
  { value: 'bible', label: 'Bible reading', icon: 'book' },
  { value: 'prayer', label: 'Prayer point', icon: 'pray' },
  { value: 'sermon', label: 'Sermon', icon: 'mic' },
  { value: 'announcement', label: 'Announcement', icon: 'megaphone' },
  { value: 'testimony', label: 'Testimony', icon: 'heart' },
  { value: 'speaker', label: 'Speaker / Minister', icon: 'user' },
  { value: 'ticker', label: 'Announcement ticker', icon: 'radio' },
  { value: 'custom', label: 'Custom item', icon: 'notes' },
];

const KIND_ICON: Record<ProgrammeItemKind, IconName> = Object.fromEntries(
  ITEM_KINDS.map((k) => [k.value, k.icon]),
) as Record<ProgrammeItemKind, IconName>;

const KIND_LABEL: Record<ProgrammeItemKind, string> = Object.fromEntries(
  ITEM_KINDS.map((k) => [k.value, k.label]),
) as Record<ProgrammeItemKind, string>;

export function ProgrammePage() {
  const programmes = useAppStore((s) => s.data.programmes);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const hymns = useAppStore((s) => s.data.hymns);
  const prayers = useAppStore((s) => s.data.prayers);
  const sermons = useAppStore((s) => s.data.sermons);
  const announcements = useAppStore((s) => s.data.announcements);
  const testimonies = useAppStore((s) => s.data.testimonies);
  const speakers = useAppStore((s) => s.data.speakers);
  const tickerEnabled = useAppStore((s) => s.data.settings.ticker.enabled);

  const [selectedId, setSelectedId] = useState<string | null>(activeProgrammeId);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<ServiceType>('sunday');
  const [newDate, setNewDate] = useState(todayIso());
  const [newTime, setNewTime] = useState('09:00');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Add-item form
  const [kind, setKind] = useState<ProgrammeItemKind>('section');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [customText, setCustomText] = useState('');
  const [refId, setRefId] = useState('');
  const [reference, setReference] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const selected = useMemo(
    () => programmes.find((p) => p.id === selectedId) ?? null,
    [programmes, selectedId],
  );

  useEffect(() => {
    if (selectedId && programmes.some((p) => p.id === selectedId)) return;
    if (activeProgrammeId && programmes.some((p) => p.id === activeProgrammeId)) {
      setSelectedId(activeProgrammeId);
    } else if (programmes.length > 0) {
      setSelectedId(programmes[0].id);
    } else {
      setSelectedId(null);
    }
  }, [programmes, selectedId, activeProgrammeId]);

  const resetItemForm = () => {
    setTitle('');
    setNote('');
    setCustomText('');
    setRefId('');
    setReference('');
  };

  const handleCreateProgramme = () => {
    const created = useAppStore.getState().addProgramme({
      title:
        newTitle.trim() || `${SERVICE_TYPES.find((t) => t.value === newType)?.label ?? 'Service'}`,
      type: newType,
      date: newDate,
      startTime: newTime,
    });
    setSelectedId(created.id);
    setNewTitle('');
    toast('Programme created.');
  };

  const handleAddItem = () => {
    if (!selected) return;
    let itemTitle = title.trim();
    let itemRefId: string | undefined;
    let itemNote = note.trim();
    let itemReference: string | undefined;
    let itemCustomText: string | undefined;

    switch (kind) {
      case 'section':
        if (!itemTitle) itemTitle = 'Service Section';
        break;
      case 'custom':
        if (!itemTitle && !customText.trim()) {
          toast('Enter a title or content for the custom item.', 'error');
          return;
        }
        if (!itemTitle) itemTitle = 'Custom Item';
        itemCustomText = customText.trim() || undefined;
        break;
      case 'hymn': {
        const hymn = hymns.find((h) => h.id === refId);
        if (!hymn) {
          toast('Choose a hymn from the library.', 'error');
          return;
        }
        itemTitle = hymn.title;
        itemRefId = hymn.id;
        break;
      }
      case 'bible': {
        const ref = reference.trim() || title.trim();
        if (!ref) {
          toast('Enter a Bible reference, e.g. John 3:16-18.', 'error');
          return;
        }
        itemReference = ref;
        itemTitle = ref;
        itemCustomText = customText.trim() || undefined;
        if (!parseReference(ref) && !itemCustomText) {
          toast(
            'That reference could not be parsed. Add pasted text below or check the spelling.',
            'error',
          );
          return;
        }
        break;
      }
      case 'prayer': {
        const prayer = prayers.find((p) => p.id === refId);
        if (!prayer) {
          toast('Choose a prayer.', 'error');
          return;
        }
        itemTitle = prayer.title || 'Prayer Point';
        itemRefId = prayer.id;
        if (!itemNote) itemNote = prayer.reference;
        break;
      }
      case 'sermon': {
        const sermon = sermons.find((s) => s.id === refId);
        if (!sermon) {
          toast('Choose a sermon.', 'error');
          return;
        }
        itemTitle = sermon.title;
        itemRefId = sermon.id;
        if (!itemNote) itemNote = sermon.speaker;
        break;
      }
      case 'announcement': {
        const ann = announcements.find((a) => a.id === refId);
        if (!ann) {
          toast('Choose an announcement.', 'error');
          return;
        }
        itemTitle = ann.title;
        itemRefId = ann.id;
        break;
      }
      case 'testimony': {
        const t = testimonies.find((x) => x.id === refId);
        if (!t) {
          toast('Choose a testimony.', 'error');
          return;
        }
        itemTitle = `${t.testifierName} — Testimony`;
        itemRefId = t.id;
        break;
      }
      case 'speaker': {
        const sp = speakers.find((x) => x.id === refId);
        if (!sp) {
          toast('Choose a speaker.', 'error');
          return;
        }
        itemTitle = sp.name;
        itemRefId = sp.id;
        if (!itemNote) itemNote = sp.title;
        break;
      }
      case 'ticker':
        itemTitle = title.trim() || 'Announcement ticker';
        break;
      default:
        break;
    }

    useAppStore.getState().addProgrammeItem(selected.id, {
      kind,
      title: itemTitle,
      refId: itemRefId,
      note: itemNote || undefined,
      reference: itemReference,
      customText: itemCustomText,
    });
    resetItemForm();
    toast(`Added "${itemTitle}" to ${selected.title}.`);
  };

  const presentItem = async (item: ProgrammeItem) => {
    if (item.kind === 'ticker') {
      useAppStore.getState().updateTickerSettings({ enabled: !tickerEnabled });
      toast(tickerEnabled ? 'Ticker disabled.' : 'Ticker enabled.');
      return;
    }
    setBusyItemId(item.id);
    try {
      const slides = await slidesForProgrammeItem(
        item,
        useAppStore.getState().data,
        useBibleStore.getState().translationId,
      );
      if (slides.length === 0) {
        toast(`No content could be generated for "${item.title}".`, 'error');
        return;
      }
      const key = `programme:${item.id}`;
      preparePreview({
        slides,
        title: item.title || selected?.title || 'Programme',
        feature: slides[0]?.feature ?? null,
        format: 'fullscreen',
        index: 0,
        sourceId: key,
        presentationKey: key,
        deck: slides,
      });
      toast(
        `Prepared in internal preview: ${item.title}. OBS Studio controls when it is published to the audience output.`,
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetIndex: number) => {
    event.preventDefault();
    if (selected && dragIndex !== null && dragIndex !== targetIndex) {
      useAppStore.getState().moveProgrammeItem(selected.id, dragIndex, targetIndex);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const previewState = usePreviewStore();
  const currentItemIndex = selected
    ? selected.items.findIndex((item) => `programme:${item.id}` === previewState.presentationKey)
    : -1;
  const currentItem = currentItemIndex >= 0 ? selected?.items[currentItemIndex] : undefined;
  useWorkspaceQuickActions(
    <div className="col" style={{ gap: 10 }}>
      {selected && (
        <div className="qa-section">
          <div className="qa-section-title">Programme navigation</div>
          <div className="qa-info">
            {selected.title} · {selected.items.length} item
            {selected.items.length === 1 ? '' : 's'}
          </div>
          <div className="qa-actions">
            <Button
              size="sm"
              icon="chevronLeft"
              disabled={currentItemIndex < 0 || previewState.index <= 0}
              onClick={() => navigatePrepared(-1)}
            >
              Previous slide
            </Button>
            <Button
              size="sm"
              icon="chevronRight"
              disabled={
                previewState.slides.length === 0 ||
                previewState.index >= previewState.slides.length - 1
              }
              onClick={() => navigatePrepared(1)}
            >
              Next slide
            </Button>
          </div>
          <Select
            aria-label="Programme items"
            value={currentItem ? currentItem.id : ''}
            onChange={(e) => {
              const item = selected.items.find((entry) => entry.id === e.target.value);
              if (item) void presentItem(item);
            }}
          >
            <option value="">— Choose a programme item —</option>
            {selected.items.map((item, index) => (
              <option key={item.id} value={item.id}>
                {index + 1}. {item.title}
              </option>
            ))}
          </Select>
          {currentItem && (
            <Button
              size="sm"
              variant="primary"
              icon="play"
              disabled={busyItemId === currentItem.id}
              onClick={() => void presentItem(currentItem)}
            >
              Preview current item
            </Button>
          )}
        </div>
      )}
      <PreviewQuickActions showFormat={false} showNavigation />
    </div>,
  );

  return (
    <div className="page">
      <PageHeader
        title="Service Programme"
        subtitle="Plan the order of service, then select any item to prepare it in the internal preview."
      />

      <div className="two-pane">
        <div className="col col-gap-lg side-sticky">
          <Card title="Create programme">
            <div className="col">
              <Field label="Service title">
                <Input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Sunday Celebration Service"
                />
              </Field>
              <Field label="Service type">
                <Select value={newType} onChange={(e) => setNewType(e.target.value as ServiceType)}>
                  {SERVICE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="form-grid">
                <Field label="Date">
                  <Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
                </Field>
                <Field label="Start time">
                  <Input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} />
                </Field>
              </div>
              <Button variant="primary" icon="plus" onClick={handleCreateProgramme}>
                Create programme
              </Button>
            </div>
          </Card>

          <Card title={`Programmes (${programmes.length})`}>
            {programmes.length === 0 ? (
              <EmptyState
                compact
                icon="calendar"
                title="No programmes yet"
                message="Use the form above to create your first service programme."
              />
            ) : (
              <div className="list">
                {programmes.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`list-item${p.id === selectedId ? ' active' : ''}`}
                    onClick={() => setSelectedId(p.id)}
                  >
                    <div className="grow">
                      <div className="list-item-title truncate">{p.title}</div>
                      <div className="list-item-sub truncate">
                        {SERVICE_TYPES.find((t) => t.value === p.type)?.label ?? p.type}
                        {p.date ? ` · ${formatDate(p.date)}` : ''}
                        {p.startTime ? ` · ${formatTime(p.startTime)}` : ''} · {p.items.length} item
                        {p.items.length === 1 ? '' : 's'}
                      </div>
                    </div>
                    {p.id === activeProgrammeId && <Badge tone="gold">Active</Badge>}
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="col col-gap-lg">
          {!selected ? (
            <Card>
              <EmptyState
                icon="calendar"
                title="Select or create a programme"
                message="Programmes hold the order of service: sections, hymns, Bible readings, prayers, announcements, sermon notes, testimonies and speakers."
              />
            </Card>
          ) : (
            <>
              <Card
                title="Programme details"
                actions={
                  <>
                    {selected.id !== activeProgrammeId && (
                      <Button
                        size="sm"
                        icon="check"
                        onClick={() => {
                          useAppStore.getState().setActiveProgramme(selected.id);
                          toast('Set as active programme.');
                        }}
                      >
                        Set active
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="danger"
                      icon="trash"
                      onClick={() => setDeleteTarget(selected.id)}
                    >
                      Delete
                    </Button>
                  </>
                }
              >
                <div className="form-grid">
                  <Field label="Service title" className="span-2">
                    <Input
                      value={selected.title}
                      onChange={(e) =>
                        useAppStore
                          .getState()
                          .updateProgramme(selected.id, { title: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Service type">
                    <Select
                      value={selected.type}
                      onChange={(e) =>
                        useAppStore
                          .getState()
                          .updateProgramme(selected.id, { type: e.target.value as ServiceType })
                      }
                    >
                      {SERVICE_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className="form-grid" style={{ gap: 10 }}>
                    <Field label="Date">
                      <Input
                        type="date"
                        value={selected.date}
                        onChange={(e) =>
                          useAppStore
                            .getState()
                            .updateProgramme(selected.id, { date: e.target.value })
                        }
                      />
                    </Field>
                    <Field label="Start time">
                      <Input
                        type="time"
                        value={selected.startTime}
                        onChange={(e) =>
                          useAppStore
                            .getState()
                            .updateProgramme(selected.id, { startTime: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                </div>
              </Card>

              <Card
                title="Add item"
                description="Build the order of service. Items can be reordered afterwards."
              >
                <div className="col">
                  <div className="form-grid">
                    <Field label="Item type">
                      <Select
                        value={kind}
                        onChange={(e) => {
                          setKind(e.target.value as ProgrammeItemKind);
                          resetItemForm();
                        }}
                      >
                        {ITEM_KINDS.map((k) => (
                          <option key={k.value} value={k.value}>
                            {k.label}
                          </option>
                        ))}
                      </Select>
                    </Field>

                    {kind === 'section' && (
                      <>
                        <Field label="Section title">
                          <Input
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="e.g. Opening Prayer"
                          />
                        </Field>
                        <Field label="Minister / notes (optional)" className="span-2">
                          <Input
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="e.g. Pastor John"
                          />
                        </Field>
                      </>
                    )}

                    {kind === 'custom' && (
                      <>
                        <Field label="Title">
                          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                        </Field>
                        <Field label="Content to project (optional)" className="span-2">
                          <Textarea
                            rows={3}
                            value={customText}
                            onChange={(e) => setCustomText(e.target.value)}
                            placeholder="Text shown on screen"
                          />
                        </Field>
                      </>
                    )}

                    {kind === 'hymn' && (
                      <>
                        <Field label="Hymn">
                          <Select value={refId} onChange={(e) => setRefId(e.target.value)}>
                            <option value="">— Choose hymn —</option>
                            {hymns.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.title}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Note (optional)">
                          <Input
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="e.g. Choir ministration"
                          />
                        </Field>
                      </>
                    )}

                    {kind === 'bible' && (
                      <>
                        <Field label="Bible reference" hint="e.g. John 3:16-18 or Psalm 23">
                          <Input
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            placeholder="John 3:16"
                          />
                        </Field>
                        <Field label="Label / minister (optional)">
                          <Input
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="e.g. First Reading"
                          />
                        </Field>
                        <Field
                          label="Pasted passage text (optional)"
                          className="span-2"
                          hint="Used if no Bible translation is loaded, or to override the translation for this item."
                        >
                          <Textarea
                            rows={2}
                            value={customText}
                            onChange={(e) => setCustomText(e.target.value)}
                          />
                        </Field>
                      </>
                    )}

                    {kind === 'prayer' && (
                      <Field label="Prayer" className="span-2">
                        <Select value={refId} onChange={(e) => setRefId(e.target.value)}>
                          <option value="">— Choose prayer —</option>
                          {prayers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title || '(untitled prayer)'}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    )}

                    {kind === 'sermon' && (
                      <Field label="Sermon" className="span-2">
                        <Select value={refId} onChange={(e) => setRefId(e.target.value)}>
                          <option value="">— Choose sermon —</option>
                          {sermons.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    )}

                    {kind === 'announcement' && (
                      <Field label="Announcement" className="span-2">
                        <Select value={refId} onChange={(e) => setRefId(e.target.value)}>
                          <option value="">— Choose announcement —</option>
                          {announcements.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.title}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    )}

                    {kind === 'testimony' && (
                      <Field label="Testimony" className="span-2">
                        <Select value={refId} onChange={(e) => setRefId(e.target.value)}>
                          <option value="">— Choose testimony —</option>
                          {testimonies.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.testifierName} ({t.kind})
                            </option>
                          ))}
                        </Select>
                      </Field>
                    )}

                    {kind === 'speaker' && (
                      <>
                        <Field label="Speaker">
                          <Select value={refId} onChange={(e) => setRefId(e.target.value)}>
                            <option value="">— Choose speaker —</option>
                            {speakers.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Note (optional)">
                          <Input
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Role in the service"
                          />
                        </Field>
                      </>
                    )}

                    {kind === 'ticker' && (
                      <Field label="Label (optional)" className="span-2">
                        <Input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Announcement ticker"
                        />
                      </Field>
                    )}
                  </div>
                  <div className="row">
                    <Button variant="primary" icon="plus" onClick={handleAddItem}>
                      Add to programme
                    </Button>
                    <span className="tiny dim">
                      Tip: add library content first (hymns, prayers, sermons, testimonies) to pick
                      it here.
                    </span>
                  </div>
                </div>
              </Card>

              <Card
                title={`Order of service (${selected.items.length})`}
                description="Drag items or use the arrows to reorder. Preview loads the item into the internal preview; OBS Studio controls when it is published to the audience output."
              >
                {selected.items.length === 0 ? (
                  <EmptyState
                    compact
                    icon="list"
                    title="No items yet"
                    message="Add sections, hymns, readings, prayers and more using the form above."
                  />
                ) : (
                  <div className="col col-gap-sm">
                    {selected.items.map((item, itemIndex) => (
                      <div
                        key={item.id}
                        className={`programme-item${
                          dragIndex === itemIndex ? ' dragging' : ''
                        }${dragOverIndex === itemIndex ? ' drag-over' : ''}`}
                        draggable
                        onDragStart={() => setDragIndex(itemIndex)}
                        onDragEnd={() => {
                          setDragIndex(null);
                          setDragOverIndex(null);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverIndex(itemIndex);
                        }}
                        onDrop={(e) => handleDrop(e, itemIndex)}
                      >
                        <button
                          type="button"
                          className="drag-handle"
                          aria-label={`Drag ${item.title} to reorder`}
                        >
                          <Icon name="grip" size={16} />
                        </button>
                        <span className="programme-mini-index">{itemIndex + 1}</span>
                        <span className="item-kind-icon">
                          <Icon name={KIND_ICON[item.kind]} size={17} />
                        </span>
                        <div className="grow">
                          <div className="row" style={{ gap: 6 }}>
                            <span className="list-item-title truncate">{item.title}</span>
                            <Badge>{KIND_LABEL[item.kind]}</Badge>
                          </div>
                          <div className="list-item-sub truncate">
                            {[item.reference, item.note, item.customText]
                              .filter(Boolean)
                              .join(' · ') || 'No extra details'}
                          </div>
                        </div>
                        <IconButton
                          icon="chevronUp"
                          label="Move up"
                          disabled={itemIndex === 0}
                          onClick={() =>
                            useAppStore
                              .getState()
                              .moveProgrammeItem(selected.id, itemIndex, itemIndex - 1)
                          }
                        />
                        <IconButton
                          icon="chevronDown"
                          label="Move down"
                          disabled={itemIndex === selected.items.length - 1}
                          onClick={() =>
                            useAppStore
                              .getState()
                              .moveProgrammeItem(selected.id, itemIndex, itemIndex + 1)
                          }
                        />
                        {item.kind === 'speaker' && item.refId && (
                          <Button
                            size="sm"
                            icon="user"
                            onClick={() => {
                              const sp = speakers.find((s) => s.id === item.refId);
                              if (sp) {
                                prepareSpeakerPreview(sp, sp.id);
                                toast(`Speaker card prepared in the internal preview: ${sp.name}`);
                              }
                            }}
                          >
                            Lower third
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="primary"
                          icon={item.kind === 'ticker' ? 'radio' : 'play'}
                          disabled={busyItemId === item.id}
                          onClick={() => void presentItem(item)}
                        >
                          {item.kind === 'ticker'
                            ? tickerEnabled
                              ? 'Stop ticker'
                              : 'Start ticker'
                            : busyItemId === item.id
                              ? 'Loading…'
                              : 'Preview'}
                        </Button>
                        <IconButton
                          icon="trash"
                          label={`Remove ${item.title}`}
                          variant="danger"
                          onClick={() =>
                            useAppStore.getState().removeProgrammeItem(selected.id, item.id)
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete programme?"
        message="This removes the programme and its order of service. Library items (hymns, prayers, etc.) are not affected."
        confirmLabel="Delete programme"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteProgramme(deleteTarget);
            toast('Programme deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
