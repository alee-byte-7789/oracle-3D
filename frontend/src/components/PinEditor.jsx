import { useState } from "react";
import Icon from "./Icon";

/**
 * Floating card for naming a new pin or editing a saved one.
 * editor: { mode: "new" | "edit", coords, point:[x,y], place?, name? }
 */
export default function PinEditor({ editor, onSave, onDelete, onRoute, onClose }) {
  const editing = editor.mode === "edit";
  const [name, setName] = useState(editor.place?.name ?? editor.name ?? "");
  const [note, setNote] = useState(editor.place?.note ?? "");

  const W = 300;
  const x = Math.min(Math.max(12, editor.point[0] - W / 2), window.innerWidth - W - 12);
  const y = Math.min(Math.max(80, editor.point[1] - 236), window.innerHeight - 260);

  const save = () => {
    if (!name.trim()) return;
    onSave(name, note);
  };
  const onKey = (e) => {
    if (e.key === "Enter") save();
    if (e.key === "Escape") onClose();
  };

  return (
    <div className="pin-editor hud" style={{ left: x, top: y, width: W }} onKeyDown={onKey}>
      <div className="pin-editor__head">
        <span className="pin-editor__icon">
          <Icon name={editing ? "bookmark" : "bookmarkPlus"} size={16} />
        </span>
        <b>{editing ? "Saved place" : "Pin this spot"}</b>
        <button className="icon-btn sm" onClick={onClose} aria-label="Close">
          <Icon name="close" size={14} />
        </button>
      </div>
      <label className="pin-editor__field">
        <span>Name</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Home, Ali's hostel, Gate 4" maxLength={60} />
      </label>
      <label className="pin-editor__field">
        <span>Note (optional, also searchable)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. parking behind block C" maxLength={80} />
      </label>
      <div className="pin-editor__coords mono">
        {editor.coords[1].toFixed(5)}, {editor.coords[0].toFixed(5)}
      </div>
      <div className="pin-editor__actions">
        {editing && (
          <>
            <button className="btn" onClick={onRoute} data-tip="Route here">
              <Icon name="route" size={14} />
            </button>
            <button className="btn btn--danger" onClick={onDelete} data-tip="Delete">
              <Icon name="trash" size={14} />
            </button>
          </>
        )}
        <button className="btn btn--primary" onClick={save} disabled={!name.trim()}>
          <Icon name="bookmark" size={14} /> {editing ? "Save changes" : "Save place"}
        </button>
      </div>
    </div>
  );
}
