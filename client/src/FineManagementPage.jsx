import { useCallback, useEffect, useMemo, useState } from 'react';
import { downloadDaysExcel, downloadDaysPdf } from './daysDownloadExport';
import './FineManagementPage.css';

const initialDraft = () => ({ fineName: '', adjustmentType: 'days', adjustmentValue: '1', direction: 'add', studentIds: [] });

function currentMonthKey() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}`;
}

function shiftMonth(month, amount) {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthTitle(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

function createdDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
  }).format(new Date(value));
}

function displayFineId(id) {
  return `FINE-${String(id || '').slice(0, 8).toUpperCase()}`;
}

function fineAdjustment(entry, ascii = false) {
  const sign = entry.direction === 'reduce' ? (ascii ? '-' : '−') : '+';
  const value = Number(entry.adjustmentValue || 0);
  if (entry.adjustmentType === 'days') return `${sign} ${value} day${value === 1 ? '' : 's'}`;
  const amount = value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign} ${ascii ? 'Rs.' : '₹'} ${amount}`;
}

function fineDraft(entry) {
  return {
    fineName: entry.fineName || '',
    adjustmentType: entry.adjustmentType || 'days',
    adjustmentValue: String(entry.adjustmentValue ?? 1),
    direction: entry.direction || 'add',
    studentIds: [...(entry.studentIds || [])],
  };
}

function sameFineDraft(first, second) {
  return first.fineName.trim() === second.fineName
    && first.adjustmentType === second.adjustmentType
    && Number(first.adjustmentValue) === Number(second.adjustmentValue)
    && first.direction === second.direction
    && [...first.studentIds].sort().join('|') === [...second.studentIds].sort().join('|');
}

function studentSearchText(student) {
  return [student.account_number, student.admission_number, student.full_name, student.room,
    student.academic_year, student.department, student.email, student.mobile_number]
    .map(value => String(value || '').toLocaleLowerCase()).join(' ');
}

function FineDefinitionFields({ draft, setDraft, disabled, idPrefix }) {
  const set = field => event => setDraft(current => ({ ...current, [field]: event.target.value }));
  return (
    <div className="ma-fine-definition-grid">
      <label className="ma-fine-field ma-fine-name-field"><span>Fine name</span><input maxLength={160} value={draft.fineName} onChange={set('fineName')} disabled={disabled} placeholder="e.g. Dinner checking · Nov 14" /></label>
      <label className="ma-fine-field"><span>Adjustment type</span><select id={`${idPrefix}-type`} value={draft.adjustmentType} onChange={set('adjustmentType')} disabled={disabled}><option value="days">Fine days</option><option value="amount">Fine amount</option></select></label>
      <label className="ma-fine-field"><span>Adjustment direction</span><select id={`${idPrefix}-direction`} value={draft.direction} onChange={set('direction')} disabled={disabled}><option value="add">Add</option><option value="reduce">Reduce</option></select></label>
      <label className="ma-fine-field"><span>{draft.adjustmentType === 'days' ? 'Days' : 'Amount (₹)'}</span><input type="number" min={draft.adjustmentType === 'days' ? '1' : '0.01'} step={draft.adjustmentType === 'days' ? '1' : '0.01'} value={draft.adjustmentValue} onChange={set('adjustmentValue')} disabled={disabled} /></label>
    </div>
  );
}

function downloadFine(entry, kind, month) {
  const headers = ['Account number', 'Admission number', 'Student name', 'Room number', 'Adjustment per student'];
  const rows = entry.students.length
    ? entry.students.map(student => [student.account_number || '—', student.admission_number || '—', student.full_name || '—', student.room || '—', fineAdjustment(entry, true)])
    : [['—', '—', 'No students assigned', '—', fineAdjustment(entry, true)]];
  const totalAdjustment = fineAdjustment({ ...entry, adjustmentValue: Number(entry.adjustmentValue || 0) * entry.students.length }, true);
  rows.push(['TOTAL', '', `${entry.students.length} students`, '', totalAdjustment]);
  const filename = `${displayFineId(entry.id)}-${month.replace('-', '_')}.${kind === 'excel' ? 'xlsx' : 'pdf'}`;
  if (kind === 'excel') {
    downloadDaysExcel({ filename, headers, rows });
    return;
  }
  downloadDaysPdf({
    filename,
    headerLabel: 'DigiMessBook | Fine Record',
    title: `${entry.fineName} · ${monthTitle(month)}`,
    subtitle: `${displayFineId(entry.id)} · ${createdDate(entry.createdAt)} · ${fineAdjustment(entry, true)} each · Total ${totalAdjustment} · ${entry.status}`,
    headers,
    rows,
  });
}

export default function FineManagementPage({ hostels, students, onHome, callMessAdmin }) {
  const todayMonth = currentMonthKey();
  const monthOptions = useMemo(() => Array.from({ length: 13 }, (_, index) => {
    const month = shiftMonth(todayMonth, index - 12);
    return { month, label: monthTitle(month) };
  }), [todayMonth]);
  const [month, setMonth] = useState(todayMonth);
  const [hostelId, setHostelId] = useState(() => hostels[0]?.id || '');
  const [fines, setFines] = useState([]);
  const [billStatus, setBillStatus] = useState('not_generated');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createDraft, setCreateDraft] = useState(initialDraft);
  const [createSearch, setCreateSearch] = useState('');
  const [activeFine, setActiveFine] = useState(null);
  const [mode, setMode] = useState('view');
  const [draft, setDraft] = useState(initialDraft);
  const [studentSearch, setStudentSearch] = useState('');

  useEffect(() => {
    if (!hostels.some(hostel => hostel.id === hostelId) && hostels[0]) setHostelId(hostels[0].id);
  }, [hostelId, hostels]);

  const loadFines = useCallback(async (showSpinner = true) => {
    if (!hostelId) return null;
    if (showSpinner) setLoading(true);
    setError('');
    try {
      const data = await callMessAdmin('fine-list', { hostelId, month });
      setFines(data.fines || []);
      setBillStatus(data.billStatus || 'not_generated');
      return data;
    } catch (loadError) {
      setFines([]);
      setError(loadError.message || 'Unable to load fines for this month.');
      return null;
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [callMessAdmin, hostelId, month]);

  useEffect(() => { loadFines(); }, [loadFines]);

  const selectedHostel = hostels.find(hostel => hostel.id === hostelId);
  const scopedStudents = useMemo(() => students.filter(student => student.hostel_id === hostelId), [hostelId, students]);
  const isDirty = !!activeFine && !sameFineDraft(draft, activeFine);
  const statusLabel = billStatus === 'published' ? 'Bill published'
    : billStatus === 'unpublished' ? 'Bill unpublished' : 'No bill generated';

  function matchingStudents(query, excludedIds) {
    const value = query.trim().toLocaleLowerCase();
    if (!value) return [];
    return scopedStudents.filter(student => !excludedIds.includes(student.id) && studentSearchText(student).includes(value)).slice(0, 8);
  }

  function addStudent(student, setTarget, clearSearch) {
    setTarget(current => current.studentIds.includes(student.id)
      ? current
      : { ...current, studentIds: [...current.studentIds, student.id] });
    clearSearch('');
  }

  function removeStudent(student, setTarget) {
    const ok = window.confirm(`Remove ${student.full_name} (${student.account_number}) from this fine?`);
    if (!ok) return;
    setTarget(current => ({ ...current, studentIds: current.studentIds.filter(id => id !== student.id) }));
  }

  async function createFine(event) {
    event.preventDefault();
    const adjustmentValue = Number(createDraft.adjustmentValue);
    if (!createDraft.fineName.trim() || !Number.isFinite(adjustmentValue) || adjustmentValue <= 0
      || (createDraft.adjustmentType === 'days' && !Number.isInteger(adjustmentValue))) {
      setError('Enter a fine name and a valid positive adjustment. Fine days must be a whole number.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await callMessAdmin('fine-create', { hostelId, month, ...createDraft, adjustmentValue, studentIds: createDraft.studentIds });
      setCreateDraft(initialDraft());
      setCreateSearch('');
      await loadFines(false);
      setNotice('Fine created as unpublished.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to create this fine.');
    } finally {
      setSaving(false);
    }
  }

  function openFine(entry, nextMode) {
    setActiveFine(entry);
    setMode(nextMode);
    setDraft(fineDraft(entry));
    setStudentSearch('');
    setError('');
  }

  function closeFine() {
    if (saving) return;
    if (mode === 'edit' && isDirty && !window.confirm('Discard the unsaved changes to this fine?')) return;
    setActiveFine(null);
    setStudentSearch('');
  }

  async function saveFine() {
    const adjustmentValue = Number(draft.adjustmentValue);
    if (!draft.fineName.trim() || !Number.isFinite(adjustmentValue) || adjustmentValue <= 0
      || (draft.adjustmentType === 'days' && !Number.isInteger(adjustmentValue))) {
      setError('Enter a fine name and a valid positive adjustment. Fine days must be a whole number.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await callMessAdmin('fine-update', { fineId: activeFine.id, ...draft, adjustmentValue, studentIds: draft.studentIds });
      const data = await loadFines(false);
      const updated = data?.fines?.find(entry => entry.id === activeFine.id);
      if (updated) {
        setActiveFine(updated);
        setDraft(fineDraft(updated));
      }
      setNotice('Fine changes saved.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save this fine.');
    } finally {
      setSaving(false);
    }
  }

  async function changeFineStatus(entry, updateActive = false) {
    if (saving) return;
    const nextStatus = entry.status === 'published' ? 'unpublished' : 'published';
    const message = nextStatus === 'published'
      ? `Publish ${entry.fineName}? This will apply ${fineAdjustment(entry)} to its students in the student portal.`
      : `Unpublish ${entry.fineName}? Its adjustment will be removed from the student portal.`;
    if (!window.confirm(message)) return;
    if (updateActive && isDirty) {
      setError('Save your fine edits before changing its status.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await callMessAdmin('fine-status', { fineId: entry.id, status: nextStatus });
      const data = await loadFines(false);
      const updated = data?.fines?.find(item => item.id === entry.id);
      if (updateActive && updated) setActiveFine(updated);
      setNotice(nextStatus === 'published' ? 'Fine published to the selected students.' : 'Fine unpublished.');
    } catch (statusError) {
      setError(statusError.message || 'Unable to update this fine status.');
    } finally {
      setSaving(false);
    }
  }

  function changeStatus() {
    return changeFineStatus(activeFine, true);
  }

  function changeListStatus(entry) {
    return changeFineStatus(entry);
  }

  async function deleteFine() {
    if (!window.confirm(`Delete ${activeFine.fineName}? This removes the fine and its student assignments.`)) return;
    setSaving(true);
    setError('');
    try {
      await callMessAdmin('fine-delete', { fineId: activeFine.id });
      setActiveFine(null);
      await loadFines(false);
      setNotice('Fine deleted.');
    } catch (deleteError) {
      setError(deleteError.message || 'Unable to delete this fine.');
    } finally {
      setSaving(false);
    }
  }

  const billStatusClass = billStatus === 'published' ? 'is-published' : billStatus === 'unpublished' ? 'is-unpublished' : 'is-missing';

  return (
    <>
      <div className="ma-subpage-heading ma-fine-back-heading">
        <button className="ma-back-home" onClick={onHome}>← Home</button>
        <div><span className="ma-eyebrow">MESS ADMIN · ADJUSTMENTS</span><h1>Fine Management</h1><p>Create and publish day or amount adjustments for selected students.</p></div>
        <span className="ma-count-pill">{fines.length} fine{fines.length === 1 ? '' : 's'}</span>
      </div>

      {error && <div className="ma-alert ma-fine-alert" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
      {notice && <div className="ma-fine-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}

      <section className="ma-fine-title-card" aria-label="Fine period and bill status">
        <div><span className="ma-eyebrow">TITLE SECTION</span><h2>{selectedHostel?.name || 'Select a hostel'} <i>·</i> {monthTitle(month)}</h2><p>Fines are tracked separately for each hostel and month.</p></div>
        <label className="ma-fine-selector"><span>Hostel</span><select aria-label="Select hostel" value={hostelId} onChange={event => setHostelId(event.target.value)}>{hostels.map(hostel => <option value={hostel.id} key={hostel.id}>{hostel.name}</option>)}</select></label>
        <label className="ma-fine-selector"><span>Month &amp; year</span><select aria-label="Select fine month" value={month} onChange={event => setMonth(event.target.value)}>{monthOptions.map(option => <option value={option.month} key={option.month}>{option.label}</option>)}</select></label>
        <div className={`ma-fine-bill-status ${billStatusClass}`}><span>Bill status</span><b>{statusLabel}</b></div>
      </section>

      <section className="ma-fine-panel" aria-labelledby="ma-fine-create-title">
        <div className="ma-fine-panel-heading"><div><span className="ma-eyebrow">SECTION 2</span><h2 id="ma-fine-create-title">Create a fine</h2><p>Choose a day or amount adjustment, then add the students it applies to.</p></div><span className="ma-fine-panel-icon">＋</span></div>
        <form className="ma-fine-create-form" onSubmit={createFine}>
          <FineDefinitionFields draft={createDraft} setDraft={setCreateDraft} disabled={saving || !hostelId} idPrefix="create-fine" />
          <div className="ma-fine-student-picker">
            <label className="ma-fine-field"><span>Add students <small>{createDraft.studentIds.length} selected</small></span><input type="search" value={createSearch} onChange={event => setCreateSearch(event.target.value)} placeholder="Search account, admission no., name, room…" disabled={saving || !hostelId} /></label>
            {createSearch.trim() && <div className="ma-fine-search-results">{matchingStudents(createSearch, createDraft.studentIds).map(student => <button type="button" key={student.id} onClick={() => addStudent(student, setCreateDraft, setCreateSearch)}><b>{student.full_name}</b><span>{student.account_number} · Room {student.room || '—'}{student.admission_number ? ` · ${student.admission_number}` : ''}</span><i>＋ Add</i></button>)}{matchingStudents(createSearch, createDraft.studentIds).length === 0 && <p>No matching students in this hostel.</p>}</div>}
            {!!createDraft.studentIds.length && <div className="ma-fine-added-students">{createDraft.studentIds.map(id => {
              const student = scopedStudents.find(item => item.id === id);
              if (!student) return null;
              return <span className="ma-fine-student-chip" key={id}><b>{student.full_name}</b><small>{student.account_number}</small><button type="button" aria-label={`Remove ${student.full_name}`} onClick={() => removeStudent(student, setCreateDraft)}>×</button></span>;
            })}</div>}
          </div>
          <div className="ma-fine-create-footer"><p>Fine ID and creation date are assigned automatically. New fines start unpublished.</p><button type="submit" className="ma-fine-primary" disabled={saving || !hostelId}>{saving ? 'Creating…' : 'Create fine'}</button></div>
        </form>
      </section>

      <section className="ma-fine-panel ma-fine-manage-panel" aria-labelledby="ma-fine-manage-title">
        <div className="ma-fine-panel-heading"><div><span className="ma-eyebrow">SECTION 3</span><h2 id="ma-fine-manage-title">Manage fines</h2><p>{selectedHostel?.name || 'Selected hostel'} · {monthTitle(month)}</p></div><span className="ma-fine-count">{fines.length} entries</span></div>
        {loading ? <div className="ma-fine-loading"><span className="ma-spinner" /> Loading fines…</div> : fines.length ? (
          <div className="ma-fine-list" role="list">
            {fines.map(entry => <article className="ma-fine-list-row" role="listitem" key={entry.id}>
              <div className="ma-fine-list-name"><span className="ma-fine-adjustment-icon">{entry.adjustmentType === 'days' ? 'D' : '₹'}</span><span><b>{entry.fineName}</b><small>{displayFineId(entry.id)} · Created {createdDate(entry.createdAt)}</small></span></div>
              <div className={`ma-fine-value ${entry.direction === 'reduce' ? 'is-reduced' : ''}`}>{fineAdjustment(entry)}</div>
              <div className="ma-fine-student-count">{entry.studentCount} student{entry.studentCount === 1 ? '' : 's'}</div>
              <span className={`ma-fine-status ${entry.status === 'published' ? 'is-published' : 'is-unpublished'}`}>{entry.status}</span>
              <div className="ma-fine-row-actions"><button type="button" disabled={saving} onClick={() => openFine(entry, 'view')}>View</button><button type="button" disabled={saving} onClick={() => openFine(entry, 'edit')}>Edit</button><button type="button" className={entry.status === 'published' ? 'is-unpublish' : 'is-publish'} disabled={saving} onClick={() => changeListStatus(entry)}>{entry.status === 'published' ? 'Unpublish' : 'Publish'}</button></div>
            </article>)}
          </div>
        ) : <div className="ma-fine-empty"><b>No fines for {monthTitle(month)}</b><span>Create an entry above to add a fine or days adjustment.</span></div>}
      </section>

      {activeFine && (
        <div className="ma-fine-modal-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeFine(); }}>
          <section className="ma-fine-modal" role="dialog" aria-modal="true" aria-labelledby="ma-fine-modal-title">
            <header className="ma-fine-modal-header"><span className="ma-fine-adjustment-icon">{activeFine.adjustmentType === 'days' ? 'D' : '₹'}</span><div><span className="ma-eyebrow">{mode === 'edit' ? 'EDIT FINE' : 'FINE DETAILS'} · {monthTitle(month)}</span><h2 id="ma-fine-modal-title">{activeFine.fineName}</h2><small>{displayFineId(activeFine.id)} · Created {createdDate(activeFine.createdAt)}</small></div><button type="button" disabled={saving} onClick={closeFine} aria-label="Close fine details">×</button></header>
            <div className="ma-fine-modal-body">
              {error && <div className="ma-alert ma-fine-modal-alert" role="alert">{error}</div>}
              <div className="ma-fine-readonly-meta"><div><span>Fine ID</span><b>{displayFineId(activeFine.id)}</b></div><div><span>Date of creation</span><b>{createdDate(activeFine.createdAt)}</b></div><div><span>Number of students</span><b>{draft.studentIds.length}</b></div><div><span>Status</span><b className={`ma-fine-status-text ${activeFine.status === 'published' ? 'is-published' : 'is-unpublished'}`}>{activeFine.status}</b></div></div>
              <FineDefinitionFields draft={draft} setDraft={setDraft} disabled={mode !== 'edit' || saving} idPrefix="edit-fine" />
              <section className="ma-fine-detail-students" aria-labelledby="ma-fine-student-title"><div className="ma-fine-detail-heading"><div><h3 id="ma-fine-student-title">Students added to this fine</h3><span>{draft.studentIds.length} student{draft.studentIds.length === 1 ? '' : 's'}</span></div></div>
                {mode === 'edit' && <div className="ma-fine-student-picker"><label className="ma-fine-field"><span>Search and add a student</span><input type="search" value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="Account, admission no., name, room…" disabled={saving} /></label>
                  {studentSearch.trim() && <div className="ma-fine-search-results">{matchingStudents(studentSearch, draft.studentIds).map(student => <button type="button" key={student.id} onClick={() => addStudent(student, setDraft, setStudentSearch)}><b>{student.full_name}</b><span>{student.account_number} · Room {student.room || '—'}{student.admission_number ? ` · ${student.admission_number}` : ''}</span><i>＋ Add</i></button>)}{matchingStudents(studentSearch, draft.studentIds).length === 0 && <p>No matching students in this hostel.</p>}</div>}
                </div>}
                <div className="ma-fine-detail-student-list">{draft.studentIds.map(id => {
                  const student = scopedStudents.find(item => item.id === id) || activeFine.students.find(item => item.id === id);
                  if (!student) return null;
                  return <div className="ma-fine-detail-student" key={id}><span className="ma-fine-student-avatar">{student.full_name?.slice(0, 1).toUpperCase() || 'S'}</span><span><b>{student.full_name}</b><small>{student.account_number} · Admission {student.admission_number || '—'} · Room {student.room || '—'}</small></span>{mode === 'edit' && <button type="button" className="ma-fine-remove-student" aria-label={`Remove ${student.full_name}`} disabled={saving} onClick={() => removeStudent(student, setDraft)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v5m4-5v5" /></svg></button>}</div>;
                })}{draft.studentIds.length === 0 && <p className="ma-fine-no-students">No students are assigned to this fine.</p>}</div>
              </section>
              <div className="ma-fine-export-actions"><span>Download this fine and its student list</span><div><button type="button" onClick={() => downloadFine({ ...activeFine, students: draft.studentIds.map(id => scopedStudents.find(student => student.id === id) || activeFine.students.find(student => student.id === id)).filter(Boolean) }, 'pdf', month)}>Download PDF</button><button type="button" onClick={() => downloadFine({ ...activeFine, students: draft.studentIds.map(id => scopedStudents.find(student => student.id === id) || activeFine.students.find(student => student.id === id)).filter(Boolean) }, 'excel', month)}>Download Excel</button></div></div>
              {mode === 'edit' && isDirty && <p className="ma-fine-unsaved-note">Save your changes before publishing, unpublishing, or deleting this fine.</p>}
            </div>
            <footer className="ma-fine-modal-actions">
              {mode === 'view' ? <><button type="button" className="ma-fine-secondary" onClick={closeFine}>Close</button><button type="button" className="ma-fine-primary" onClick={() => setMode('edit')}>Edit fine</button></> : <>
                <button type="button" className="ma-fine-secondary" disabled={saving} onClick={closeFine}>Cancel</button>
                <button type="button" className="ma-fine-primary" disabled={saving || !isDirty} onClick={saveFine}>{saving ? 'Saving…' : 'Save changes'}</button>
                <button type="button" className={activeFine.status === 'published' ? 'ma-fine-warning' : 'ma-fine-publish'} disabled={saving || isDirty} onClick={changeStatus}>{activeFine.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                <button type="button" className="ma-fine-delete" disabled={saving || isDirty} onClick={deleteFine}>Delete fine</button>
              </>}
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
