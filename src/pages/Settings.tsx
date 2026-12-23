import { useState, useRef, useEffect, type ChangeEvent, type FormEvent } from "react";
import { useSetting } from "@/hooks/useSetting";
import { Pencil, Camera, Trash2, Building2, MapPin, Phone, Mail, Save, X, User, AlertTriangle, LogOut, Plus, Receipt, RefreshCw, SlidersHorizontal, Sun, Moon, Briefcase, Settings as SettingsIcon, Lock, Eye, EyeOff, Layers, Tag, Banknote } from "lucide-react";
import { applyTheme, getStoredTheme, type ThemeMode } from "@/lib/theme";
import { DEFAULT_EXTRA_CHARGES, DEFAULT_INVOICE_GROUPS, sanitizeExtraCharges, sanitizeInvoiceGroups, type InvoiceItemGroup, type InvoicePricingMode } from "@/lib/invoiceItems";
import { useAtom, useAtomValue } from 'jotai';
import { userAtom, alertAtom, alertTypeAtom, alertMessageAtom, syncStatusAtom } from '@/store/atoms';
import { changeUserEmail, changeUserPassword, signOutUser, updateUserProfile } from '@/hooks/useAuth';
import { requestAccountDeletion } from '@/lib/accountDeletion';
import { useModalKeyboard } from '@/lib/useModalKeyboard';
import { getSupabaseClient } from '@/lib/supabase';
import { describeSyncError, getSyncConflicts, getSyncQueueCount, synchronizeUserData } from '@/db/cloudSync';
import { getActiveInstallationId } from '@/db/syncContext';
import {
    checkScheduledSyncDue,
    getNextScheduledSync,
    getSyncStatusRecord,
    markScheduledSlotDone,
    recordSyncOutcome,
    type SyncStatusRecord,
} from '@/lib/syncSchedule';

/* Item 58: the settings page is split into category tabs.
   Cards stay mounted while their tab is inactive (hidden), so
   unsaved form drafts survive tab switches. */
type SettingsTab = 'business' | 'account' | 'invoice' | 'preferences' | 'sync';

/* Item 91: password field with lock icon + eye reveal,
   matching the auth page fields. */
function SettingsPasswordField(props: {
    id: string;
    autoComplete: string;
    placeholder: string;
    minLength?: number;
    value: string;
    onChange: (value: string) => void;
}) {
    const [visible, setVisible] = useState(false);
    return (
        <div className="settings-password-field">
            <Lock size={18} aria-hidden="true" className="settings-password-icon" />
            <input
                id={props.id}
                className="input-field"
                type={visible ? 'text' : 'password'}
                autoComplete={props.autoComplete}
                placeholder={props.placeholder}
                minLength={props.minLength}
                value={props.value}
                onChange={(event) => props.onChange(event.target.value)}
            />
            <button
                type="button"
                className="settings-password-eye"
                aria-label={visible ? 'Hide password' : 'Show password'}
                aria-pressed={visible}
                onClick={() => setVisible((v) => !v)}
            >
                {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
        </div>
    );
}
const SETTINGS_TABS: Array<{ id: SettingsTab; label: string; icon: typeof Building2 }> = [
    { id: 'business', label: 'Business', icon: Briefcase },
    { id: 'account', label: 'Account', icon: User },
    { id: 'invoice', label: 'Invoice', icon: Receipt },
    { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
    { id: 'sync', label: 'Data & Sync', icon: RefreshCw },
];

export default function Settings() {
    const user = useAtomValue(userAtom);
    const [activeTab, setActiveTab] = useState<SettingsTab>('business');
    /* The Preferences tab's appearance control mirrors the
       sidebar theme pill: both write through applyTheme, and
       this observer keeps the control in step when the pill
       (or anything else) flips the theme. */
    const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
    useEffect(() => {
        const observer = new MutationObserver(() => {
            setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
        });
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme'],
        });
        return () => observer.disconnect();
    }, []);
    const initialDisplayName =
        typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : '';
    const [accountName, setAccountName] = useState(initialDisplayName);
    const [savedName, setSavedName] = useState(initialDisplayName);
    const [newEmail, setNewEmail] = useState('');
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [accountError, setAccountError] = useState('');
    const [accountMessages, setAccountMessages] = useState<string[]>([]);
    const [accountSaving, setAccountSaving] = useState(false);

    const [signOutError, setSignOutError] = useState('');
    const [, setAlert] = useAtom(alertAtom);
    const [, setAlertType] = useAtom(alertTypeAtom);
    const [, setAlertMessage] = useAtom(alertMessageAtom);
    const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    /* Item 76: danger-zone account deletion. Double
       verification: type DELETE, then the account password. */
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteTyped, setDeleteTyped] = useState('');
    const [deletePassword, setDeletePassword] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [nameSaving, setNameSaving] = useState(false);

    useModalKeyboard(showSignOutConfirm, () => setShowSignOutConfirm(false), () => void handleSignOut());
    useModalKeyboard(showDeleteConfirm, () => setShowDeleteConfirm(false), () => void handleDeleteAccount());
    const handleSignOut = async () => {
        setSignOutError('');
        try {
            await signOutUser();
        } catch (error) {
            setSignOutError(error instanceof Error ? error.message : 'Could not sign out.');
        }
    };

    const handleDeleteAccount = async () => {
        if (deleting) return;
        setDeleteError('');
        if (deleteTyped.trim() !== 'DELETE') {
            setDeleteError('Type DELETE to confirm.');
            return;
        }
        if (!deletePassword) {
            setDeleteError('Enter your password to confirm.');
            return;
        }
        setDeleting(true);
        try {
            // Second verification: the account password itself.
            const { error: verifyError } = await getSupabaseClient().auth.signInWithPassword({
                email: user?.email ?? '',
                password: deletePassword,
            });
            if (verifyError) {
                setDeleteError('Password is incorrect.');
                return;
            }
            await requestAccountDeletion();
            setShowDeleteConfirm(false);
            await signOutUser();
        } catch (error) {
            setDeleteError(error instanceof Error ? error.message : 'Could not request account deletion.');
        } finally {
            setDeleting(false);
        }
    };

    const passwordTouched = currentPassword !== '' || newPassword !== '' || confirmPassword !== '';
    const accountDirty =
        accountName.trim() !== savedName.trim() || newEmail.trim() !== '' || passwordTouched;

    // One card, one Save: display name, email change and password change are
    // applied together — only the parts the user actually filled in.
    const saveAccount = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setAccountError('');
        setAccountMessages([]);

        const wantsEmail = newEmail.trim() !== '';
        if (wantsEmail && newEmail.trim().toLowerCase() === (user?.email ?? '').toLowerCase()) {
            setAccountError('The new email is the same as your current email address.');
            return;
        }
        if (passwordTouched) {
            if (!currentPassword) {
                setAccountError('Enter your current password to change your password.');
                return;
            }
            if (newPassword.length < 8) {
                setAccountError('New password must be at least 8 characters.');
                return;
            }
            if (newPassword !== confirmPassword) {
                setAccountError('New password and confirm password do not match.');
                return;
            }
            if (newPassword === currentPassword) {
                setAccountError('New password must be different from the current password.');
                return;
            }
        }
        if (!accountDirty) {
            setAccountError('No changes to save.');
            return;
        }

        setAccountSaving(true);
        const messages: string[] = [];
        try {
            if (accountName.trim() !== savedName.trim()) {
                await updateUserProfile({ displayName: accountName });
                setSavedName(accountName.trim());
                messages.push('Display name updated.');
            }
            if (wantsEmail) {
                await changeUserEmail(newEmail);
                setNewEmail('');
                messages.push('Email change requested — confirmation links were sent to BOTH your current email and your new email. You must click the link in both inboxes, otherwise your login email will not change. If you cannot find them, check your spam/junk folder.');
            }
            if (passwordTouched) {
                await changeUserPassword(currentPassword, newPassword);
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
                messages.push('Password changed.');
            }
            setAccountMessages(messages);
        } catch (error) {
            if (messages.length > 0) setAccountMessages(messages);
            setAccountError(error instanceof Error ? error.message : 'Could not save the account changes.');
        } finally {
            setAccountSaving(false);
        }
    };

    // Company name
    const [companyName, setCompanyName, loading] = useSetting("companyName", "Company Name");
    const [isEditingName, setIsEditingName] = useState(false);
    const [nameInput, setNameInput] = useState(companyName);

    // Profile picture (stored as base64 string in settings)
    const [profilePic, setProfilePic] = useSetting<string | null>("profilePic", null);

    // Extra business info — edited through a draft form (ContactDetailsForm)
    // so a value is written once, on Save, not on every keystroke.
    const [businessAddress, setBusinessAddress, businessAddressLoading] = useSetting("businessAddress", "");
    const [businessPhone, setBusinessPhone, businessPhoneLoading] = useSetting("businessPhone", "");
    const [businessEmail, setBusinessEmail, businessEmailLoading] = useSetting("businessEmail", "");
    const contactLoading = businessAddressLoading || businessPhoneLoading || businessEmailLoading;

    // Invoice items catalogue + pricing mode — edited via InvoiceItemsForm.
    const [invoiceItems, setInvoiceItems, invoiceItemsLoading] = useSetting<InvoiceItemGroup[]>("invoiceItems", DEFAULT_INVOICE_GROUPS);
    const [invoicePricingMode, setInvoicePricingMode, invoicePricingModeLoading] = useSetting<InvoicePricingMode>("invoicePricingMode", "area");
    const [invoiceExtraCharges, setInvoiceExtraCharges, invoiceExtraChargesLoading] = useSetting<string[]>("invoiceExtraCharges", DEFAULT_EXTRA_CHARGES);

    const fileInputRef = useRef<HTMLInputElement>(null);

    // Handle profile picture upload
    const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            setAlertType("error");
            setAlertMessage("تصویر کا سائز 2MB سے کم ہونا چاہیے۔");
            setAlert(true);
            setTimeout(() => setAlert(false), 3000);
            return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
            const base64 = reader.result as string;
            setProfilePic(base64);
        };
        reader.readAsDataURL(file);
    };

    const handleRemoveImage = () => {
        setProfilePic(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    // Handle company name save
    const handleSaveName = async () => {
        if (nameSaving) return;
        setNameSaving(true);
        try {
            if (nameInput.trim()) {
                await setCompanyName(nameInput.trim());
            }
            setIsEditingName(false);
        } finally {
            setNameSaving(false);
        }
    };

    const handleCancelName = () => {
        setNameInput(companyName);
        setIsEditingName(false);
    };

    if (loading) {
        return (
            <div className="settings-container">
                <div className="settings-card">
                    <div className="skeleton skeleton-title" />
                    <div className="skeleton skeleton-line" />
                    <div className="skeleton skeleton-line short" />
                </div>
            </div>
        );
    }

    return (
        <div dir="ltr" className="settings-container">
            <style>{`
                .settings-container {
                    max-width: 800px;
                    margin: 0 auto;
                    font-family: var(--font-ui);
                }
                .settings-header {
                    margin-bottom: 32px;
                }
                .settings-header h2 {
                    font-size: 28px;
                    font-weight: 700;
                    color: var(--text-primary);
                    margin: 0 0 6px 0;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    line-height: 1;
                }
                .settings-header h2 svg {
                    display: block;
                    flex-shrink: 0;
                }
                .settings-header p {
                    color: var(--text-secondary);
                    margin: 0;
                    font-size: 15px;
                }
                /* Item 58: category tabs. */
                .settings-tabs {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 10px;
                    margin-bottom: 24px;
                }
                .settings-tab {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    height: 42px;
                    padding: 0 18px;
                    border: 1px solid var(--border-color);
                    border-radius: 12px;
                    background: var(--bg-card);
                    color: var(--text-secondary);
                    font-family: var(--font-ui);
                    font-size: 0.9rem;
                    font-weight: 600;
                    line-height: 1;
                    cursor: pointer;
                    transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease;
                }
                .settings-tab:hover {
                    border-color: #C3D1FB;
                    color: var(--text-primary);
                }
                .settings-tab.active {
                    background: var(--accent-blue);
                    border-color: var(--accent-blue);
                    color: #fff;
                }
                :root[data-theme="dark"] .settings-tab {
                    background: #232F47;
                }
                :root[data-theme="dark"] .settings-tab:hover {
                    border-color: #3D5178;
                }
                :root[data-theme="dark"] .settings-tab.active {
                    background: var(--accent-blue);
                    border-color: var(--accent-blue);
                    color: #fff;
                }
                /* Inactive tabs' cards stay mounted (drafts survive)
                   but hidden. */
                .settings-card[hidden] {
                    display: none;
                }
                /* Preferences: appearance choice. */
                .theme-choice {
                    display: inline-flex;
                    gap: 4px;
                    padding: 4px;
                    border: 1px solid var(--border-color);
                    border-radius: 12px;
                    background: var(--bg-primary);
                }
                .theme-option {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    height: 38px;
                    padding: 0 20px;
                    border: none;
                    border-radius: 9px;
                    background: transparent;
                    color: var(--text-secondary);
                    font-family: var(--font-ui);
                    font-size: 0.9rem;
                    font-weight: 600;
                    line-height: 1;
                    cursor: pointer;
                    transition: background 0.2s ease, color 0.2s ease;
                }
                .theme-option.active {
                    background: var(--bg-card);
                    color: var(--text-primary);
                    box-shadow: var(--shadow-card);
                }
                :root[data-theme="dark"] .theme-choice {
                    background: #141E33;
                }
                :root[data-theme="dark"] .theme-option.active {
                    background: #2B3852;
                }
                .settings-card {
                    background: var(--bg-card);
                    border: 1px solid var(--border-color);
                    border-radius: 16px;
                    padding: 28px;
                    margin-bottom: 20px;
                    box-shadow: var(--shadow-card);
                }
                /* Item 76: danger zone */
                .settings-card.danger-zone {
                    border-color: #FECACA;
                }
                .danger-zone .card-title {
                    color: #DC2626;
                }
                .danger-zone .card-title svg {
                    color: inherit;
                }
                .sign-out-card .card-title svg {
                    color: #DC2626;
                }
                :root[data-theme="dark"] .sign-out-card .card-title svg {
                    color: #F87171;
                }
                :root[data-theme="dark"] .settings-card.danger-zone {
                    border-color: #7F2D3A;
                }
                :root[data-theme="dark"] .danger-zone .card-title {
                    color: #F87171;
                }
                .card-title {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 16px;
                    font-weight: 700;
                    line-height: 1;
                    color: var(--text-primary);
                    margin: 0 0 20px 0;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                    border-bottom: 1px solid var(--border-color);
                    padding-bottom: 12px;
                }
                .card-title svg {
                    display: block;
                    flex-shrink: 0;
                    color: var(--accent-blue);
                }
                .sync-rows {
                    display: flex;
                    flex-direction: column;
                    margin-bottom: 16px;
                }
                .sync-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: baseline;
                    gap: 16px;
                    padding: 7px 0;
                    border-bottom: 1px solid var(--border-color);
                    font-size: 0.9rem;
                }
                .sync-row:last-child {
                    border-bottom: none;
                }
                .sync-label {
                    color: var(--text-secondary);
                }
                .sync-value {
                    color: var(--text-primary);
                    font-weight: 600;
                    text-align: right;
                }
                .form-subheading {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 13px;
                    font-weight: 700;
                    line-height: 1;
                    color: var(--text-primary);
                    text-transform: uppercase;
                    letter-spacing: 0.3px;
                    margin: 22px 0 14px 0;
                }
                .form-subheading svg {
                    display: block;
                    flex-shrink: 0;
                    color: var(--accent-blue);
                }
                .unsaved-warning {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    background: #FFFBEB;
                    border: 1px solid #FDE68A;
                    color: #92400E;
                    padding: 10px 12px;
                    border-radius: 8px;
                    font-size: 13px;
                    font-weight: 500;
                    line-height: 1.3;
                    margin-top: 14px;
                    /* Item 62: ease in like other guidance. */
                    animation: card-in-soft 200ms ease-out backwards;
                }
                .unsaved-warning svg {
                    display: block;
                    flex-shrink: 0;
                }
                
                /* Profile Section */
                .profile-section {
                    display: flex;
                    align-items: center;
                    gap: 24px;
                    flex-wrap: wrap;
                }
                .profile-avatar-wrapper {
                    position: relative;
                    width: 120px;
                    height: 120px;
                    flex-shrink: 0;
                }
                .profile-avatar {
                    width: 100%;
                    height: 100%;
                    border-radius: 50%;
                    object-fit: cover;
                    border: 3px solid var(--border-color);
                    background: var(--table-header-bg);
                }
                .profile-avatar-icon {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: var(--text-secondary);
                }
                .profile-avatar-placeholder {
                    width: 100%;
                    height: 100%;
                    border-radius: 50%;
                    background: linear-gradient(135deg, var(--accent-blue), var(--accent-blue-hover));
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 42px;
                    font-weight: 700;
                    border: 3px solid var(--border-color);
                }
                .profile-avatar-overlay {
                    position: absolute;
                    bottom: 4px;
                    right: 4px;
                    background: var(--accent-blue);
                    color: white;
                    width: 36px;
                    height: 36px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    border: 3px solid var(--bg-card);
                    transition: background 0.2s;
                }
                .profile-avatar-overlay:hover {
                    background: var(--accent-blue-hover);
                }
                .profile-avatar-overlay svg {
                    display: block;
                    flex-shrink: 0;
                }
                .profile-info {
                    flex: 1;
                    min-width: 200px;
                }
                .profile-info h3 {
                    margin: 0 0 6px 0;
                    font-size: 22px;
                    color: var(--text-primary);
                }
                .profile-info p {
                    margin: 0;
                    color: var(--text-secondary);
                    font-size: 14px;
                }
                .profile-actions {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 10px;
                    margin-top: 14px;
                }
                
                /* Buttons */
                .btn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                    height: 42px;
                    padding: 0 20px;
                    border-radius: 8px;
                    font-size: 14px;
                    font-weight: 500;
                    font-family: var(--font-ui);
                    cursor: pointer;
                    border: 1px solid transparent;
                    transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
                }
                .btn-primary {
                    background: linear-gradient(135deg, #3B82F6, #2563EB);
                    color: white;
                    box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25);
                }
                .btn-primary:hover {
                    background: linear-gradient(135deg, #2563EB, #1D4ED8);
                    transform: translateY(-1px);
                    box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
                }
                .btn-primary:active {
                    transform: translateY(0) scale(0.98);
                    box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25);
                }
                .btn-secondary {
                    background: #ffffff;
                    color: var(--text-primary);
                    border-color: var(--border-color);
                }
                .btn-secondary:hover {
                    background: #EFF6FF;
                    color: #2563EB;
                    border-color: #2563EB;
                    transform: translateY(-1px);
                    box-shadow: 0 4px 12px rgba(37, 99, 235, 0.15);
                }
                .btn-secondary:active {
                    transform: translateY(0) scale(0.98);
                }
                .btn-danger {
                    background: #fef2f2;
                    color: #dc2626;
                    border-color: #fecaca;
                }
                .btn-danger:hover {
                    background: #dc2626;
                    color: #ffffff;
                    border-color: #dc2626;
                    transform: translateY(-1px);
                    box-shadow: 0 4px 12px rgba(220, 38, 38, 0.3);
                }
                .btn-danger:active {
                    transform: translateY(0) scale(0.98);
                }
                .items-group {
                    border: 1px solid var(--border-color);
                    border-radius: 10px;
                    padding: 14px;
                    margin-bottom: 14px;
                }
                .items-group-head {
                    display: flex;
                    gap: 10px;
                    margin-bottom: 10px;
                }
                .items-group-name {
                    flex: 1;
                    font-weight: 600;
                }
                .items-row {
                    display: flex;
                    gap: 10px;
                    margin-bottom: 8px;
                }
                .items-row .input-field:first-child {
                    flex: 1;
                }
                .items-price {
                    width: 110px;
                    flex-shrink: 0;
                }
                .btn-sm {
                    height: 36px;
                    padding: 0 14px;
                    font-size: 13px;
                }

                .btn {
                    line-height: 1;
                }
                .btn svg {
                    display: block;
                    flex-shrink: 0;
                }
                .btn:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }
                
                /* Company Name Editor */
                .company-name-display {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    cursor: pointer;
                    padding: 8px 12px;
                    border-radius: 8px;
                    transition: background 0.2s;
                    width: fit-content;
                }
                .company-name-display:hover {
                    background: #f3f4f6;
                }
                .company-name-text {
                    font-size: 20px;
                    font-weight: 600;
                    color: var(--text-primary);
                }
                .edit-icon-inline {
                    color: var(--text-secondary);
                    width: 16px;
                    height: 16px;
                    opacity: 0;
                    transition: opacity 0.2s;
                }
                .company-name-display:hover .edit-icon-inline {
                    opacity: 1;
                }
                .company-name-input-group {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 8px;
                }
                .input-field {
                    min-width: 0;
                    height: 42px;
                    padding: 8px 12px;
                    border: 1px solid var(--border-color);
                    border-radius: 8px;
                    font-size: 16px;
                    font-family: var(--font-ui);
                    color: var(--text-primary);
                    background: var(--bg-card);
                    outline: none;
                    transition: border-color 0.2s, box-shadow 0.2s;
                }
                .input-field:focus {
                    border-color: var(--accent-blue);
                    box-shadow: 0 0 0 3px var(--accent-blue-light);
                }
                
                /* Form Grid */
                .form-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
                    gap: 20px;
                }
                .form-group {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .form-label {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-family: var(--font-ui);
                    font-size: 13px;
                    font-weight: 600;
                    line-height: 1;
                    color: var(--text-secondary);
                    text-transform: uppercase;
                    letter-spacing: 0.3px;
                }
                .form-label svg {
                    display: block;
                    flex-shrink: 0;
                }
                .form-hint {
                    font-size: 12px;
                    color: var(--text-secondary);
                    margin: 0;
                }
                
                /* Skeleton Loading */
                .skeleton {
                    background: linear-gradient(90deg, #f3f4f6 25%, var(--border-color) 50%, #f3f4f6 75%);
                    background-size: 200% 100%;
                    animation: shimmer 1.5s infinite;
                    border-radius: 8px;
                }
                .skeleton-title {
                    height: 28px;
                    width: 60%;
                    margin-bottom: 16px;
                }
                .skeleton-line {
                    height: 16px;
                    width: 100%;
                    margin-bottom: 10px;
                }
                .skeleton-line.short {
                    width: 40%;
                }
                @keyframes shimmer {
                    0% { background-position: 200% 0; }
                    100% { background-position: -200% 0; }
                }
                
                /* RTL Support for Urdu text */
                .urdu-text {
                    font-family: 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', 'Urdu Typesetting', serif;
                }
                @media (max-width: 640px) {
                    .settings-card {
                        padding: 20px;
                    }
                    .settings-header h2 {
                        font-size: 24px;
                    }
                    .form-grid {
                        grid-template-columns: minmax(0, 1fr);
                    }
                    .company-name-input-group .input-field {
                        flex: 1 1 160px;
                    }
                }
            `}</style>

            {/* Page Header */}
            <div className="settings-header">
                <h2>
                    <SettingsIcon size={26} color="var(--accent-blue)" />
                    Settings
                </h2>
                <p>Manage your business profile and application preferences</p>
            </div>

            {/* Category tabs (item 58) */}
            <div className="settings-tabs" role="tablist" aria-label="Settings sections">
                {SETTINGS_TABS.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        className={activeTab === tab.id ? 'settings-tab active' : 'settings-tab'}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        <tab.icon size={16} aria-hidden="true" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Profile Picture & Company Name Card */}
            <div className="settings-card" hidden={activeTab !== 'business'}>
                <h3 className="card-title"><Building2 size={18} /> Business Identity</h3>

                <div className="profile-section">
                    {/* Avatar */}
                    <div className="profile-avatar-wrapper">
                        {profilePic ? (
                            <img src={profilePic} alt="Profile" className="profile-avatar" />
                        ) : (
                            <div className="profile-avatar profile-avatar-icon" aria-label="No company logo">
                                <Building2 size={48} />
                            </div>
                        )}

                        <div
                            className="profile-avatar-overlay"
                            onClick={() => fileInputRef.current?.click()}
                            title="Change picture"
                        >
                            <Camera size={16} />
                        </div>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageUpload}
                            style={{ display: "none" }}
                        />
                    </div>

                    {/* Info */}
                    <div className="profile-info">
                        {isEditingName ? (
                            <div className="company-name-input-group">
                                <div className="input-icon-wrap settings-field-flex">
                                    <Building2 size={18} aria-hidden="true" />
                                    <input
                                        autoFocus
                                        className="input-field"
                                        value={nameInput}
                                        onChange={(e) => setNameInput(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") handleSaveName();
                                            if (e.key === "Escape") handleCancelName();
                                        }}
                                        placeholder="Company Name"
                                    />
                                </div>
                                <button className="btn btn-primary btn-sm" disabled={nameSaving} data-loading={nameSaving || undefined} onClick={handleSaveName}>
                                    <Save size={14} /> Save
                                </button>
                                <button className="btn btn-secondary btn-sm" onClick={handleCancelName}>
                                    <X size={14} /> Cancel
                                </button>
                            </div>
                        ) : (
                            <div
                                className="company-name-display"
                                onClick={() => {
                                    setNameInput(companyName);
                                    setIsEditingName(true);
                                }}
                            >
                                <span className="company-name-text">{companyName}</span>
                                <Pencil className="edit-icon-inline" />
                            </div>
                        )}

                        <p className="urdu-text">روزنامچہ رجسٹر — Daily Account Register</p>

                        <div className="profile-actions">
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <Camera size={14} /> {profilePic !== null ? "Change Picture" : "Upload Picture"}
                            </button>

                            {profilePic !== null && (
                                <button
                                    className="btn btn-danger btn-sm"
                                    onClick={handleRemoveImage}
                                >
                                    <Trash2 size={14} /> Remove
                                </button>
                            )}
                        </div>
                        {profilePic === null && (
                            <p className="form-hint" style={{ marginTop: "8px" }}>No company logo selected</p>
                        )}
                    </div>
                </div>
            </div>

            <div className="settings-card" hidden={activeTab !== 'account'}>
                <h3 className="card-title"><User size={18} /> Account</h3>
                <form onSubmit={saveAccount}>
                    <div className="form-grid">
                        <div className="form-group">
                            <label className="form-label" htmlFor="account-current-email">Current email</label>
                            <div className="input-icon-wrap">
                                <Mail size={18} aria-hidden="true" />
                                <input
                                    id="account-current-email"
                                    className="input-field"
                                    value={user?.email ?? ''}
                                    placeholder="Your current email"
                                    readOnly
                                    dir="ltr"
                                />
                            </div>
                        </div>
                        <div className="form-group">
                            <label className="form-label" htmlFor="account-display-name">Display name</label>
                            <div className="input-icon-wrap">
                                <User size={18} aria-hidden="true" />
                                <input
                                    id="account-display-name"
                                    className="input-field"
                                    autoComplete="name"
                                    placeholder="Your display name"
                                    value={accountName}
                                    onChange={(event) => setAccountName(event.target.value)}
                                />
                            </div>
                        </div>
                        <div className="form-group">
                            <label className="form-label" htmlFor="account-new-email">New email (optional)</label>
                            <div className="input-icon-wrap">
                                <Mail size={18} aria-hidden="true" />
                                <input
                                    id="account-new-email"
                                    className="input-field"
                                    type="email"
                                    autoComplete="email"
                                    value={newEmail}
                                    onChange={(event) => setNewEmail(event.target.value)}
                                    placeholder="Leave blank to keep your current email"
                                    dir="ltr"
                                />
                            </div>
                        </div>
                    </div>
                    <p className="form-hint" style={{ marginTop: "10px" }}>
                        For security, Roznamcha sends a confirmation link to both your current email and your new email, and both links must be clicked. Your login email stays the same until then.
                    </p>

                    <h4 className="form-subheading"><Save size={15} /> Change password (optional)</h4>
                    <div className="form-grid">
                        <div className="form-group">
                            <label className="form-label" htmlFor="account-current-password">Current password</label>
                            <SettingsPasswordField
                                id="account-current-password"
                                placeholder="Enter your current password"
                                autoComplete="current-password"
                                value={currentPassword}
                                onChange={setCurrentPassword}
                            />
                        </div>
                        <div className="form-group">
                            <label className="form-label" htmlFor="account-new-password">New password</label>
                            <SettingsPasswordField
                                id="account-new-password"
                                placeholder="Enter a new password"
                                autoComplete="new-password"
                                minLength={8}
                                value={newPassword}
                                onChange={setNewPassword}
                            />
                        </div>
                        <div className="form-group">
                            <label className="form-label" htmlFor="account-confirm-password">Confirm new password</label>
                            <SettingsPasswordField
                                id="account-confirm-password"
                                placeholder="Confirm the new password"
                                autoComplete="new-password"
                                minLength={8}
                                value={confirmPassword}
                                onChange={setConfirmPassword}
                            />
                        </div>
                    </div>

                    {accountDirty && accountMessages.length === 0 && (
                        <p className="unsaved-warning" role="alert">
                            <AlertTriangle size={15} /> You have unsaved changes — click Save changes to apply them.
                        </p>
                    )}
                    {accountError && <p role="alert" className="auth-error">{accountError}</p>}
                    {accountMessages.map((message) => (
                        <p key={message} role="status" className="auth-success">{message}</p>
                    ))}
                    <button className="btn btn-primary" type="submit" disabled={accountSaving} data-loading={accountSaving || undefined} style={{ marginTop: "14px" }}>
                        <Save size={14} /> {accountSaving ? 'Saving…' : 'Save changes'}
                    </button>
                </form>
            </div>

            {/* Contact Details Card — draft form, saved explicitly.
                These details print on the Roznamcha report and the Invoice. */}
            <div className="settings-card" hidden={activeTab !== 'business'}>
                <h3 className="card-title"><Phone size={18} /> Contact Details</h3>
                {contactLoading ? (
                    <div>
                        <div className="skeleton skeleton-line" />
                        <div className="skeleton skeleton-line short" />
                    </div>
                ) : (
                    <ContactDetailsForm
                        initialAddress={businessAddress}
                        initialPhone={businessPhone}
                        initialEmail={businessEmail}
                        onSave={async (values) => {
                            await setBusinessAddress(values.address);
                            await setBusinessPhone(values.phone);
                            await setBusinessEmail(values.email);
                        }}
                    />
                )}
            </div>

            {/* Invoice Items Card — the invoice DESCRIPTION dropdown
                catalogue (groups, item names, prices) and pricing mode. */}
            <div className="settings-card" hidden={activeTab !== 'invoice'}>
                <h3 className="card-title"><Receipt size={18} /> Invoice Items</h3>
                {(invoiceItemsLoading || invoicePricingModeLoading || invoiceExtraChargesLoading) ? (
                    <div>
                        <div className="skeleton skeleton-line" />
                        <div className="skeleton skeleton-line short" />
                    </div>
                ) : (
                    <InvoiceItemsForm
                        initialGroups={invoiceItems}
                        initialMode={invoicePricingMode}
                        initialCharges={invoiceExtraCharges}
                        onSave={async (groups, mode, charges) => {
                            await setInvoiceItems(groups);
                            await setInvoicePricingMode(mode);
                            await setInvoiceExtraCharges(charges);
                        }}
                    />
                )}
            </div>

            {/* Preferences (item 58) */}
            <div className="settings-card" hidden={activeTab !== 'preferences'}>
                <h3 className="card-title"><SlidersHorizontal size={18} /> Preferences</h3>
                <p className="form-hint" style={{ marginBottom: "14px" }}>
                    Appearance for this device. The sidebar switch changes the same setting.
                </p>
                <div className="theme-choice" role="group" aria-label="Appearance">
                    <button
                        type="button"
                        className={theme === 'light' ? 'theme-option active' : 'theme-option'}
                        aria-pressed={theme === 'light'}
                        onClick={() => applyTheme('light')}
                    >
                        <Sun size={16} aria-hidden="true" /> Light
                    </button>
                    <button
                        type="button"
                        className={theme === 'dark' ? 'theme-option active' : 'theme-option'}
                        aria-pressed={theme === 'dark'}
                        onClick={() => applyTheme('dark')}
                    >
                        <Moon size={16} aria-hidden="true" /> Dark
                    </button>
                </div>
            </div>

            {/* Cloud Synchronization — status + manual sync (item 47) */}
            <div hidden={activeTab !== 'sync'}>
                <SyncStatusCard />
            </div>

            {/* Sign Out */}
            <div className="settings-card sign-out-card" hidden={activeTab !== 'account'}>
                <h3 className="card-title"><LogOut size={18} /> Sign Out</h3>
                <p className="form-hint" style={{ marginBottom: "14px" }}>
                    Signed in as {user?.email}. Sign out of Roznamcha on this device.
                </p>
                {signOutError && <p role="alert" className="auth-error">{signOutError}</p>}
                <button className="btn btn-danger" type="button" onClick={() => setShowSignOutConfirm(true)}>
                    <LogOut size={14} /> Sign Out
                </button>
                {showSignOutConfirm && (
                    <div
                        className="modal-overlay"
                        onPointerDown={(e) => {
                            if (e.target === e.currentTarget) setShowSignOutConfirm(false);
                        }}
                    >
                        <div
                            className="modal"
                            role="dialog"
                            aria-modal="true"
                            aria-label="Confirm sign out"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button type="button" className="modal-close-x" onClick={() => setShowSignOutConfirm(false)} aria-label="Close">
                                <X size={18} />
                            </button>
                            <div className="confirm-badge"><LogOut /></div>
                            <h4>سائن آؤٹ</h4>
                            <p>کیا آپ واقعی سائن آؤٹ کرنا چاہتے ہیں؟</p>
                            <div className="modal-actions">
                                <button type="button" className="btn cancel-btn" disabled={signingOut} onClick={() => setShowSignOutConfirm(false)}>
                                    <span className="urdu-btn-text">منسوخ</span>
                                </button>
                                <button
                                    type="button"
                                    className="btn danger-btn"
                                    autoFocus
                                    disabled={signingOut}
                                    data-loading={signingOut || undefined}
                                    onClick={async () => {
                                        if (signingOut) return;
                                        setSigningOut(true);
                                        await handleSignOut();
                                        setSigningOut(false);
                                        setShowSignOutConfirm(false);
                                    }}
                                >
                                    <LogOut size={16} /> <span className="urdu-btn-text">سائن آؤٹ</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Danger Zone — account deletion (item 76) */}
            <div className="settings-card danger-zone" hidden={activeTab !== 'account'}>
                <h3 className="card-title"><AlertTriangle size={18} /> Danger Zone</h3>
                <p className="form-hint" style={{ marginBottom: "14px" }}>
                    Delete your account and all its data. After you confirm, your data is
                    kept for 14 days — sign in any time during those 14 days to cancel.
                    After that, deletion is permanent and cannot be undone.
                </p>
                <button
                    className="btn btn-danger"
                    type="button"
                    onClick={() => {
                        setDeleteTyped('');
                        setDeletePassword('');
                        setDeleteError('');
                        setShowDeleteConfirm(true);
                    }}
                >
                    <Trash2 size={14} /> Delete Account
                </button>
                {showDeleteConfirm && (
                    <div
                        className="modal-overlay"
                        onPointerDown={(e) => {
                            if (e.target === e.currentTarget && !deleting) setShowDeleteConfirm(false);
                        }}
                    >
                        <div
                            className="modal"
                            dir="ltr"
                            role="dialog"
                            aria-modal="true"
                            aria-label="Confirm account deletion"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button type="button" className="modal-close-x" disabled={deleting} onClick={() => setShowDeleteConfirm(false)} aria-label="Close">
                                <X size={18} />
                            </button>
                            <div className="confirm-badge"><Trash2 /></div>
                            <h4>Delete account?</h4>
                            <p>
                                This schedules <strong>{user?.email}</strong> and all its data for
                                permanent deletion in 14 days. You can cancel by signing in
                                before then. Confirmation emails will be sent to your address.
                            </p>
                            <label className="form-label" htmlFor="delete-type">
                                Type <span className="delete-word">&quot;DELETE&quot;</span> to confirm
                            </label>
                            <div className="input-icon-wrap">
                                <AlertTriangle size={18} aria-hidden="true" />
                                <input
                                    id="delete-type"
                                    className="input-field"
                                    autoFocus
                                    autoComplete="off"
                                    placeholder="Type DELETE"
                                    value={deleteTyped}
                                    onChange={(e) => setDeleteTyped(e.target.value)}
                                />
                            </div>
                            <label className="form-label" htmlFor="delete-password" style={{ marginTop: "12px" }}>
                                Enter your password
                            </label>
                            <SettingsPasswordField
                                id="delete-password"
                                placeholder="Enter your password"
                                autoComplete="current-password"
                                value={deletePassword}
                                onChange={setDeletePassword}
                            />
                            {deleteError && <p role="alert" className="auth-error">{deleteError}</p>}
                            <div className="modal-actions">
                                <button
                                    type="button"
                                    className="btn danger-btn"
                                    disabled={deleting}
                                    data-loading={deleting || undefined}
                                    onClick={() => void handleDeleteAccount()}
                                >
                                    <Trash2 size={16} /> Delete my account
                                </button>
                                <button type="button" className="btn cancel-btn" disabled={deleting} onClick={() => setShowDeleteConfirm(false)}>
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

// Draft form for the contact details: typing only changes local state, so a
// cloud reload can never revert the field mid-typing (the old inputs wrote
// straight to the synced setting on every keystroke and appeared not to
// save). One Save writes all three values, once.
function ContactDetailsForm({
    initialAddress,
    initialPhone,
    initialEmail,
    onSave,
}: {
    initialAddress: string;
    initialPhone: string;
    initialEmail: string;
    onSave: (values: { address: string; phone: string; email: string }) => Promise<void>;
}) {
    const [address, setAddress] = useState(initialAddress);
    const [phone, setPhone] = useState(initialPhone);
    const [email, setEmail] = useState(initialEmail);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [saving, setSaving] = useState(false);
    const dirty =
        address.trim() !== initialAddress.trim()
        || phone.trim() !== initialPhone.trim()
        || email.trim() !== initialEmail.trim();

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError('');
        setMessage('');
        setSaving(true);
        try {
            await onSave({ address: address.trim(), phone: phone.trim(), email: email.trim() });
            setMessage('Contact details saved. They now appear on printed reports and invoices.');
        } catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : 'Could not save the contact details.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit}>
            <div className="form-grid">
                <div className="form-group">
                    <label className="form-label" htmlFor="contact-address">
                        <MapPin size={14} />
                        Business Address
                    </label>
                    <div className="input-icon-wrap">
                        <MapPin size={18} aria-hidden="true" />
                        <input
                        id="contact-address"
                        className="input-field"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="e.g. Main Bazaar, Lahore"
                        />
                    </div>
                    <p className="form-hint">This appears on printed reports and invoices</p>
                </div>

                <div className="form-group">
                    <label className="form-label" htmlFor="contact-phone">
                        <Phone size={14} />
                        Phone Number
                    </label>
                    <div className="input-icon-wrap">
                        <Phone size={18} aria-hidden="true" />
                        <input
                        id="contact-phone"
                        className="input-field"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="e.g. 0300-1234567"
                        dir="ltr"
                        />
                    </div>
                </div>

                <div className="form-group">
                    <label className="form-label" htmlFor="contact-email">
                        <Mail size={14} />
                        Email Address
                    </label>
                    <div className="input-icon-wrap">
                        <Mail size={18} aria-hidden="true" />
                        <input
                        id="contact-email"
                        className="input-field"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. info@company.com"
                        dir="ltr"
                        />
                    </div>
                </div>
            </div>
            {dirty && !message && (
                <p className="unsaved-warning" role="alert">
                    <AlertTriangle size={15} /> You have unsaved changes — click Save contact details to apply them.
                </p>
            )}
            {error && <p role="alert" className="auth-error">{error}</p>}
            {message && <p role="status" className="auth-success">{message}</p>}
            <button className="btn btn-primary" type="submit" disabled={saving} data-loading={saving || undefined} style={{ marginTop: "14px" }}>
                <Save size={14} /> {saving ? 'Saving…' : 'Save contact details'}
            </button>
        </form>
    );
}

// ─── Cloud Synchronization card (item 47) ───────────────────────────────
// Status readouts come from the shared sync status atom (kept current
// by the app's sync loop), the persisted per-user outcome record, and
// the schedule module. The button runs the SAME engine as the
// automatic sync (synchronizeUserData) — the coordinator inside it
// joins or skips a run already in flight, so a manual click can
// never overlap the periodic, scheduled, or focus-triggered syncs.
const SYNC_PHASE_LABELS: Record<string, string> = {
    idle: "Synced",
    offline: "Offline",
    syncing: "Synchronizing",
    synced: "Synced",
    pending: "Pending Changes",
    conflict: "Conflicts Need Attention",
    error: "Synchronization Failed",
};

function formatScheduledSlot(at: Date): string {
    const time = at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const now = new Date();
    const sameDay = (a: Date, b: Date) =>
        a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(at, now)) return `Today, ${time}`;
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    if (sameDay(at, tomorrow)) return `Tomorrow, ${time}`;
    return `${at.toLocaleDateString()}, ${time}`;
}

function SyncStatusCard() {
    const user = useAtomValue(userAtom);
    const [syncStatus, setSyncStatus] = useAtom(syncStatusAtom);
    const [online, setOnline] = useState(() => navigator.onLine);
    const [buttonState, setButtonState] = useState<"idle" | "running" | "success" | "failed">("idle");
    const [record, setRecord] = useState<SyncStatusRecord | null>(null);
    const [nextSlot, setNextSlot] = useState<Date>(() => getNextScheduledSync(new Date()));
    const successTimer = useRef<number | undefined>(undefined);

    useEffect(() => {
        const updateOnline = () => setOnline(navigator.onLine);
        window.addEventListener("online", updateOnline);
        window.addEventListener("offline", updateOnline);
        if (user?.id) setRecord(getSyncStatusRecord(user.id));
        const tick = window.setInterval(() => setNextSlot(getNextScheduledSync(new Date())), 60_000);
        return () => {
            window.removeEventListener("online", updateOnline);
            window.removeEventListener("offline", updateOnline);
            window.clearInterval(tick);
            if (successTimer.current !== undefined) window.clearTimeout(successTimer.current);
        };
    }, [user?.id]);

    if (!user?.id) return null;

    const runManualSync = async () => {
        if (buttonState === "running") return;
        if (!navigator.onLine) {
            setRecord(recordSyncOutcome(user.id, {
                ok: false,
                error: "You are offline. Pending changes stay queued safely on this device.",
            }));
            setButtonState("failed");
            return;
        }
        const installationId = getActiveInstallationId();
        if (!installationId) {
            setRecord(recordSyncOutcome(user.id, {
                ok: false,
                error: "The local installation identity is unavailable.",
            }));
            setButtonState("failed");
            return;
        }
        setButtonState("running");
        setSyncStatus((state) => ({ ...state, phase: "syncing", error: undefined }));
        try {
            const result = await synchronizeUserData(user.id, installationId);
            const [queued, conflicts] = await Promise.all([
                getSyncQueueCount(user.id),
                getSyncConflicts(user.id),
            ]);
            setSyncStatus({
                phase: conflicts.length > 0
                    ? "conflict"
                    : result.failures.length > 0
                        ? "error"
                        : queued > 0
                            ? "pending"
                            : "synced",
                queued,
                conflicts,
                error: result.failures[0],
            });
            if (result.failures.length > 0) {
                setRecord(recordSyncOutcome(user.id, { ok: false, error: result.failures[0] }));
                setButtonState("failed");
                return;
            }
            setRecord(recordSyncOutcome(user.id, { ok: true }));
            const dueSlot = checkScheduledSyncDue(user.id, new Date());
            if (dueSlot) markScheduledSlotDone(user.id, dueSlot);
            setNextSlot(getNextScheduledSync(new Date()));
            setButtonState("success");
            successTimer.current = window.setTimeout(() => setButtonState("idle"), 3000);
        } catch (error) {
            const message = describeSyncError(error);
            setRecord(recordSyncOutcome(user.id, { ok: false, error: message }));
            setSyncStatus((state) => ({ ...state, phase: "error", error: message }));
            setButtonState("failed");
        }
    };

    const lastError = record?.lastError ?? syncStatus.error;
    const buttonLabel = buttonState === "running"
        ? "Synchronizing..."
        : buttonState === "success"
            ? "Synced Successfully"
            : buttonState === "failed"
                ? "Retry Synchronization"
                : "Sync Now";

    return (
        <div className="settings-card">
            <h3 className="card-title"><RefreshCw size={18} /> Cloud Synchronization</h3>
            <div className="sync-rows">
                <div className="sync-row">
                    <span className="sync-label">Connection</span>
                    <span className="sync-value">{online ? "Connected" : "Offline"}</span>
                </div>
                <div className="sync-row">
                    <span className="sync-label">Status</span>
                    <span className="sync-value">{SYNC_PHASE_LABELS[syncStatus.phase] ?? syncStatus.phase}</span>
                </div>
                <div className="sync-row">
                    <span className="sync-label">Last successful sync</span>
                    <span className="sync-value">
                        {record?.lastSuccessAt ? new Date(record.lastSuccessAt).toLocaleString() : "Not recorded yet"}
                    </span>
                </div>
                <div className="sync-row">
                    <span className="sync-label">Next scheduled sync</span>
                    <span className="sync-value">{formatScheduledSlot(nextSlot)}</span>
                </div>
                <div className="sync-row">
                    <span className="sync-label">Pending uploads</span>
                    <span className="sync-value">{syncStatus.queued}</span>
                </div>
            </div>
            {lastError && (
                <p role="alert" className="auth-error" style={{ marginBottom: "14px" }}>{lastError}</p>
            )}
            <button
                className="btn btn-primary"
                type="button"
                onClick={() => { void runManualSync(); }}
                disabled={buttonState === "running"}
                data-loading={buttonState === "running" || undefined}
            >
                <RefreshCw size={14} /> {buttonLabel}
            </button>
            <p className="form-hint" style={{ marginTop: "12px" }}>
                Automatic sync runs every minute while this tab is open, and on a schedule at
                9:00 AM, 12:00 PM, 3:00 PM and 6:00 PM. Changes you save upload immediately.
            </p>
        </div>
    );
}

// ─── Invoice Items editor ────────────────────────────────────────────────
// The invoice DESCRIPTION dropdown is a per-shop catalogue, not a fixed
// flex-printing list: any shop owner keeps their own groups, item names
// and prices here. Draft form, like Contact Details — typing never writes
// to the synced setting; one Save stores the whole catalogue + pricing
// mode. Prices are kept as strings in the draft and converted on save.
interface DraftItem { label: string; price: string }
interface DraftGroup { group: string; options: DraftItem[] }

function toDraft(groups: InvoiceItemGroup[]): DraftGroup[] {
    return groups.map((g) => ({
        group: g.group,
        options: g.options.map((o) => ({ label: o.label, price: String(o.price) })),
    }));
}

function InvoiceItemsForm({
    initialGroups,
    initialMode,
    initialCharges,
    onSave,
}: {
    initialGroups: InvoiceItemGroup[];
    initialMode: InvoicePricingMode;
    initialCharges: string[];
    onSave: (groups: InvoiceItemGroup[], mode: InvoicePricingMode, charges: string[]) => Promise<void>;
}) {
    const [draft, setDraft] = useState<DraftGroup[]>(() => toDraft(sanitizeInvoiceGroups(initialGroups)));
    const [mode, setMode] = useState<InvoicePricingMode>(initialMode);
    const [charges, setCharges] = useState<string[]>(() => sanitizeExtraCharges(initialCharges));
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [saving, setSaving] = useState(false);

    const dirty =
        mode !== initialMode
        || JSON.stringify(draft) !== JSON.stringify(toDraft(sanitizeInvoiceGroups(initialGroups)))
        || JSON.stringify(charges) !== JSON.stringify(sanitizeExtraCharges(initialCharges));

    const setGroupName = (gi: number, name: string) =>
        setDraft((d) => d.map((g, i) => (i === gi ? { ...g, group: name } : g)));
    const removeGroup = (gi: number) =>
        setDraft((d) => d.filter((_, i) => i !== gi));
    const addGroup = () =>
        setDraft((d) => [...d, { group: '', options: [{ label: '', price: '' }] }]);
    const setItem = (gi: number, ii: number, field: keyof DraftItem, value: string) =>
        setDraft((d) => d.map((g, i) => (i === gi
            ? { ...g, options: g.options.map((o, j) => (j === ii ? { ...o, [field]: value } : o)) }
            : g)));
    const addItem = (gi: number) =>
        setDraft((d) => d.map((g, i) => (i === gi ? { ...g, options: [...g.options, { label: '', price: '' }] } : g)));
    const removeItem = (gi: number, ii: number) =>
        setDraft((d) => d.map((g, i) => (i === gi ? { ...g, options: g.options.filter((_, j) => j !== ii) } : g)));
    const restoreDefaults = () => {
        setDraft(toDraft(DEFAULT_INVOICE_GROUPS));
        setMode('area');
        setCharges([...DEFAULT_EXTRA_CHARGES]);
        setMessage('');
        setError('');
    };

    const setCharge = (ci: number, value: string) =>
        setCharges((c) => c.map((label, i) => (i === ci ? value : label)));
    const addCharge = () => setCharges((c) => [...c, '']);
    const removeCharge = (ci: number) =>
        setCharges((c) => c.filter((_, i) => i !== ci));

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError('');
        setMessage('');
        const cleaned: InvoiceItemGroup[] = draft
            .map((g) => ({
                group: g.group.trim(),
                options: g.options
                    .filter((o) => o.label.trim() !== '')
                    .map((o) => ({ label: o.label.trim(), price: Math.max(0, Number(o.price) || 0) })),
            }))
            .filter((g) => g.group !== '' && g.options.length > 0);
        if (cleaned.length === 0) {
            setError('Add at least one group with one item — the invoice dropdown cannot be empty.');
            return;
        }
        const cleanedCharges = sanitizeExtraCharges(charges);
        setSaving(true);
        try {
            await onSave(cleaned, mode, cleanedCharges);
            setDraft(toDraft(cleaned));
            setCharges(cleanedCharges);
            setMessage('Invoice items saved. The invoice dropdown and summary now use your items and fields.');
        } catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : 'Could not save the invoice items.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit}>
            <p className="form-hint" style={{ marginBottom: "14px" }}>
                The items in the invoice <strong>DESCRIPTION</strong> dropdown. Add your own products or
                services — any kind of shop can use the invoice, not just flex printing.
            </p>

            <div className="form-group">
                <label className="form-label">
                    <Receipt size={14} />
                    Pricing
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                            type="radio"
                            name="invoicePricingMode"
                            checked={mode === 'piece'}
                            onChange={() => setMode('piece')}
                            aria-label="Per piece pricing"
                        />
                        <span>Per piece — amount = price × quantity (for most shops)</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                            type="radio"
                            name="invoicePricingMode"
                            checked={mode === 'area'}
                            onChange={() => setMode('area')}
                            aria-label="Per measurement pricing"
                        />
                        <span>Per measurement — amount = price × quantity × width × height (flex / printing)</span>
                    </label>
                </div>
            </div>

            {draft.map((g, gi) => (
                <div className="items-group" key={gi}>
                    <div className="items-group-head">
                        <div className="input-icon-wrap settings-field-flex">
                            <Layers size={18} aria-hidden="true" />
                            <input
                                className="input-field items-group-name"
                                value={g.group}
                                onChange={(e) => setGroupName(gi, e.target.value)}
                                placeholder="Group name (e.g. China Flex)"
                                aria-label="Group name"
                            />
                        </div>
                        <button className="btn btn-secondary btn-sm" type="button" onClick={() => removeGroup(gi)}>
                            <Trash2 size={14} /> Remove group
                        </button>
                    </div>
                    {g.options.map((o, ii) => (
                        <div className="items-row" key={ii}>
                            <div className="input-icon-wrap settings-field-flex">
                                <Tag size={18} aria-hidden="true" />
                                <input
                                    className="input-field"
                                    value={o.label}
                                    onChange={(e) => setItem(gi, ii, 'label', e.target.value)}
                                    placeholder="Item name (e.g. 220 gram)"
                                    aria-label="Item name"
                                />
                            </div>
                            <div className="input-icon-wrap settings-field-price">
                                <Banknote size={18} aria-hidden="true" />
                                <input
                                    className="input-field items-price"
                                    type="number"
                                    min={0}
                                    value={o.price}
                                    onChange={(e) => setItem(gi, ii, 'price', e.target.value)}
                                    placeholder="Price"
                                    aria-label="Item price"
                                />
                            </div>
                            <button className="btn btn-secondary btn-sm" type="button" onClick={() => removeItem(gi, ii)} aria-label="Remove item">
                                <Trash2 size={14} />
                            </button>
                        </div>
                    ))}
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => addItem(gi)}>
                        <Plus size={14} /> Add item
                    </button>
                </div>
            ))}

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button className="btn btn-secondary btn-sm" type="button" onClick={addGroup}>
                    <Plus size={14} /> Add group
                </button>
                <button className="btn btn-secondary btn-sm" type="button" onClick={restoreDefaults}>
                    Restore flex defaults
                </button>
            </div>

            <div className="form-group" style={{ marginTop: "18px" }}>
                <label className="form-label">
                    <Receipt size={14} />
                    Extra charge fields
                </label>
                <p className="form-hint" style={{ marginBottom: "10px" }}>
                    These appear in the invoice summary between SubTotal and Total — rename
                    "Designing" to anything (Delivery, Installation…), remove it if your shop
                    does not need it, or add more fields. Remove all of them to hide the rows.
                </p>
                {charges.map((label, ci) => (
                    <div className="items-row" key={ci}>
                        <div className="input-icon-wrap settings-field-flex">
                            <Receipt size={18} aria-hidden="true" />
                            <input
                                className="input-field"
                                value={label}
                                onChange={(e) => setCharge(ci, e.target.value)}
                                placeholder="Field name (e.g. Designing)"
                                aria-label="Extra charge field name"
                            />
                        </div>
                        <button className="btn btn-secondary btn-sm" type="button" onClick={() => removeCharge(ci)} aria-label="Remove field">
                            <Trash2 size={14} />
                        </button>
                    </div>
                ))}
                <button className="btn btn-secondary btn-sm" type="button" onClick={addCharge}>
                    <Plus size={14} /> Add field
                </button>
            </div>

            {dirty && !message && (
                <p className="unsaved-warning" role="alert">
                    <AlertTriangle size={15} /> You have unsaved changes — click Save invoice items to apply them.
                </p>
            )}
            {error && <p role="alert" className="auth-error">{error}</p>}
            {message && <p role="status" className="auth-success">{message}</p>}
            <button className="btn btn-primary" type="submit" disabled={saving} data-loading={saving || undefined} style={{ marginTop: "14px" }}>
                <Save size={14} /> {saving ? 'Saving…' : 'Save invoice items'}
            </button>
        </form>
    );
}
