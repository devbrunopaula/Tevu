'use client';
import IconDollarSignCircle from '@/components/icon/icon-dollar-sign-circle';
import IconFacebook from '@/components/icon/icon-facebook';
import IconGithub from '@/components/icon/icon-github';
import IconHome from '@/components/icon/icon-home';
import IconLinkedin from '@/components/icon/icon-linkedin';
import IconPhone from '@/components/icon/icon-phone';
import IconTwitter from '@/components/icon/icon-twitter';
import IconUser from '@/components/icon/icon-user';
import IconX from '@/components/icon/icon-x';
import type { AccountSummary } from '@/lib/auth/access';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import React, { Fragment, useState } from 'react';

type BillingAddress = {
    id: string;
    name: string;
    email: string;
    address: string;
    city: string;
    state: string;
    zip: string;
};

type PaymentMethod = {
    id: string;
    brand: string;
    maskedNumber: string;
    image: string;
};

type AddressDraft = Omit<BillingAddress, 'id'>;

type PaymentDraft = {
    brand: string;
    number: string;
    holder: string;
    cvv: string;
    expiry: string;
};

const BILLING_STATES = [
    'Alabama',
    'Alaska',
    'Arizona',
    'Arkansas',
    'California',
    'Colorado',
    'Connecticut',
    'Delaware',
    'District of Columbia',
    'Florida',
    'Georgia',
    'Hawaii',
    'Idaho',
    'Illinois',
    'Indiana',
    'Iowa',
    'Kansas',
    'Kentucky',
    'Louisiana',
    'Maine',
    'Maryland',
    'Massachusetts',
    'Michigan',
    'Minnesota',
    'Mississippi',
    'Missouri',
    'Montana',
    'Nebraska',
    'Nevada',
    'New Hampshire',
    'New Jersey',
    'New Mexico',
    'New York',
    'North Carolina',
    'North Dakota',
    'Ohio',
    'Oklahoma',
    'Oregon',
    'Pennsylvania',
    'Rhode Island',
    'South Carolina',
    'South Dakota',
    'Tennessee',
    'Texas',
    'Utah',
    'Vermont',
    'Virginia',
    'Washington',
    'West Virginia',
    'Wisconsin',
    'Wyoming',
];

const CARD_BRANDS = ['Mastercard', 'American Express', 'Visa', 'Discover'] as const;

const INITIAL_ADDRESSES: BillingAddress[] = [
    { id: 'address-1', name: '', email: '', address: '2249 Caynor Circle', city: 'New Brunswick', state: 'New Jersey', zip: '' },
    { id: 'address-2', name: '', email: '', address: '4262 Leverton Cove Road', city: 'Springfield', state: 'Massachusetts', zip: '' },
    { id: 'address-3', name: '', email: '', address: '2692 Berkshire Circle', city: 'Knoxville', state: 'Tennessee', zip: '' },
];

const INITIAL_PAYMENTS: PaymentMethod[] = [
    { id: 'payment-1', brand: 'Mastercard', maskedNumber: 'XXXX XXXX XXXX 9704', image: '/assets/images/card-americanexpress.svg' },
    { id: 'payment-2', brand: 'American Express', maskedNumber: 'XXXX XXXX XXXX 310', image: '/assets/images/card-mastercard.svg' },
    { id: 'payment-3', brand: 'Visa', maskedNumber: 'XXXX XXXX XXXX 5264', image: '/assets/images/card-visa.svg' },
];

const emptyAddress = (): AddressDraft => ({ name: '', email: '', address: '', city: '', state: '', zip: '' });

const emptyPayment = (): PaymentDraft => ({ brand: '', number: '', holder: '', cvv: '', expiry: '' });

const addressLine = (address: AddressDraft) => [address.address, address.city, address.state, address.zip].filter(Boolean).join(', ');

const cardImage = (brand: string) => {
    switch (brand) {
        case 'Mastercard':
            return '/assets/images/card-mastercard.svg';
        case 'American Express':
            return '/assets/images/card-americanexpress.svg';
        case 'Visa':
            return '/assets/images/card-visa.svg';
        default:
            return '';
    }
};

// Persist a display mask only. The full card number and CVV are never kept.
const maskCardNumber = (value: string) => {
    const digits = value.replace(/\D/g, '');
    if (!digits) {
        return '';
    }
    return `XXXX XXXX XXXX ${digits.slice(-4)}`;
};

const SettingsModal = ({ open, title, onClose, onSubmit, children }: { open: boolean; title: string; onClose: () => void; onSubmit: () => void; children: React.ReactNode }) => {
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild
                    as={Fragment}
                    enter="ease-out duration-300"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="ease-in duration-200"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center px-4 py-8">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-300"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-200"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            <DialogPanel className="panel w-full max-w-lg overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark">
                                <button type="button" onClick={onClose} className="absolute top-4 text-gray-400 outline-none hover:text-gray-800 ltr:right-4 rtl:left-4 dark:hover:text-gray-600" aria-label="Close">
                                    <IconX />
                                </button>
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">{title}</DialogTitle>
                                <form
                                    className="p-5"
                                    autoComplete="off"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        onSubmit();
                                    }}
                                >
                                    {children}
                                    <div className="mt-8 flex items-center justify-end">
                                        <button type="button" className="btn btn-outline-danger" onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button type="submit" className="btn btn-primary ltr:ml-4 rtl:mr-4">
                                            Save
                                        </button>
                                    </div>
                                </form>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
};

const ComponentsUsersAccountSettingsTabs = ({ account }: { account: AccountSummary }) => {
    const [tabs, setTabs] = useState<string>('home');
    const showPaymentDetails = account.role === 'tenant_owner' || account.role === 'platform_super_admin';
    const [addresses, setAddresses] = useState<BillingAddress[]>(INITIAL_ADDRESSES);
    const [payments, setPayments] = useState<PaymentMethod[]>(INITIAL_PAYMENTS);
    const [addressModal, setAddressModal] = useState<{ open: boolean; editingId: string | null; draft: AddressDraft }>({ open: false, editingId: null, draft: emptyAddress() });
    const [paymentModal, setPaymentModal] = useState<{ open: boolean; editingId: string | null; draft: PaymentDraft }>({ open: false, editingId: null, draft: emptyPayment() });

    const toggleTabs = (name: string) => {
        setTabs(name);
        setAddressModal({ open: false, editingId: null, draft: emptyAddress() });
        setPaymentModal({ open: false, editingId: null, draft: emptyPayment() });
    };

    const closeAddressModal = () => setAddressModal({ open: false, editingId: null, draft: emptyAddress() });
    const closePaymentModal = () => setPaymentModal({ open: false, editingId: null, draft: emptyPayment() });

    const openAddAddress = () => setAddressModal({ open: true, editingId: null, draft: emptyAddress() });
    const openEditAddress = (address: BillingAddress) =>
        setAddressModal({
            open: true,
            editingId: address.id,
            draft: { name: address.name, email: address.email, address: address.address, city: address.city, state: address.state, zip: address.zip },
        });

    const openAddPayment = () => setPaymentModal({ open: true, editingId: null, draft: emptyPayment() });
    const openEditPayment = (payment: PaymentMethod) =>
        setPaymentModal({
            open: true,
            editingId: payment.id,
            draft: { brand: payment.brand, number: payment.maskedNumber, holder: '', cvv: '', expiry: '' },
        });

    const updateAddressDraft = (field: keyof AddressDraft, value: string) => {
        setAddressModal((current) => ({ ...current, draft: { ...current.draft, [field]: value } }));
    };

    const updatePaymentDraft = (field: keyof PaymentDraft, value: string) => {
        setPaymentModal((current) => ({ ...current, draft: { ...current.draft, [field]: value } }));
    };

    const saveAddress = () => {
        const draft: AddressDraft = {
            name: addressModal.draft.name.trim(),
            email: addressModal.draft.email.trim(),
            address: addressModal.draft.address.trim(),
            city: addressModal.draft.city.trim(),
            state: addressModal.draft.state.trim(),
            zip: addressModal.draft.zip.trim(),
        };
        const editingId = addressModal.editingId;
        const hasValue = Object.values(draft).some(Boolean);

        if (editingId) {
            setAddresses((current) => current.map((item) => (item.id === editingId ? { ...item, ...draft } : item)));
        } else if (hasValue) {
            setAddresses((current) => [...current, { id: `address-${current.length + 1}`, ...draft }]);
        }
        closeAddressModal();
    };

    const savePayment = () => {
        const brand = paymentModal.draft.brand.trim();
        const maskedNumber = maskCardNumber(paymentModal.draft.number);
        const editingId = paymentModal.editingId;

        if (!editingId && !brand && !maskedNumber) {
            closePaymentModal();
            return;
        }

        setPayments((current) => {
            if (editingId) {
                return current.map((item) => {
                    if (item.id !== editingId) {
                        return item;
                    }
                    const image = item.brand === brand ? item.image : cardImage(brand);
                    return { id: item.id, brand, maskedNumber, image };
                });
            }
            return [...current, { id: `payment-${current.length + 1}`, brand, maskedNumber, image: cardImage(brand) }];
        });
        closePaymentModal();
    };

    return (
        <div className="pt-5">
            <div className="mb-5 flex items-center justify-between">
                <h5 className="text-lg font-semibold dark:text-white-light">Settings</h5>
            </div>
            <div>
                <ul className="mb-5 overflow-y-auto whitespace-nowrap border-b border-[#ebedf2] font-semibold dark:border-[#191e3a] sm:flex">
                    <li className="inline-block">
                        <button
                            onClick={() => toggleTabs('home')}
                            className={`flex gap-2 border-b border-transparent p-4 hover:border-primary hover:text-primary ${tabs === 'home' ? '!border-primary text-primary' : ''}`}
                        >
                            <IconHome />
                            Home
                        </button>
                    </li>
                    {showPaymentDetails ? (
                        <li className="inline-block">
                            <button
                                onClick={() => toggleTabs('payment-details')}
                                className={`flex gap-2 border-b border-transparent p-4 hover:border-primary hover:text-primary ${tabs === 'payment-details' ? '!border-primary text-primary' : ''}`}
                            >
                                <IconDollarSignCircle />
                                Payment Details
                            </button>
                        </li>
                    ) : null}
                    <li className="inline-block">
                        <button
                            onClick={() => toggleTabs('preferences')}
                            className={`flex gap-2 border-b border-transparent p-4 hover:border-primary hover:text-primary ${tabs === 'preferences' ? '!border-primary text-primary' : ''}`}
                        >
                            <IconUser className="h-5 w-5" />
                            Preferences
                        </button>
                    </li>
                    <li className="inline-block">
                        <button
                            onClick={() => toggleTabs('danger-zone')}
                            className={`flex gap-2 border-b border-transparent p-4 hover:border-primary hover:text-primary ${tabs === 'danger-zone' ? '!border-primary text-primary' : ''}`}
                        >
                            <IconPhone />
                            Danger Zone
                        </button>
                    </li>
                </ul>
            </div>
            {tabs === 'home' ? (
                <div>
                    <form className="mb-5 rounded-md border border-[#ebedf2] bg-white p-4 dark:border-[#191e3a] dark:bg-black">
                        <h6 className="mb-5 text-lg font-bold">General Information</h6>
                        <div className="flex flex-col sm:flex-row">
                            <div className="mb-5 w-full sm:w-2/12 ltr:sm:mr-4 rtl:sm:ml-4">
                                <img src="/assets//images/profile-34.jpeg" alt="img" className="mx-auto h-20 w-20 rounded-full object-cover md:h-32 md:w-32" />
                            </div>
                            <div className="grid flex-1 grid-cols-1 gap-5 sm:grid-cols-2">
                                <div>
                                    <label htmlFor="name">Full Name</label>
                                    <input id="name" type="text" placeholder="Jimmy Turner" className="form-input" />
                                </div>
                                <div>
                                    <label htmlFor="profession">Profession</label>
                                    <input id="profession" type="text" placeholder="Web Developer" className="form-input" />
                                </div>
                                <div>
                                    <label htmlFor="country">Country</label>
                                    <select id="country" className="form-select text-white-dark" name="country" defaultValue="United States">
                                        <option value="All Countries">All Countries</option>
                                        <option value="United States">United States</option>
                                        <option value="India">India</option>
                                        <option value="Japan">Japan</option>
                                        <option value="China">China</option>
                                        <option value="Brazil">Brazil</option>
                                        <option value="Norway">Norway</option>
                                        <option value="Canada">Canada</option>
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="address">Address</label>
                                    <input id="address" type="text" placeholder="New York" className="form-input" />
                                </div>
                                <div>
                                    <label htmlFor="location">Location</label>
                                    <input id="location" type="text" placeholder="Location" className="form-input" />
                                </div>
                                <div>
                                    <label htmlFor="phone">Phone</label>
                                    <input id="phone" type="text" placeholder="+1 (530) 555-12121" className="form-input" />
                                </div>
                                <div>
                                    <label htmlFor="email">Email</label>
                                    <input id="email" type="email" placeholder="Jimmy@gmail.com" className="form-input" />
                                </div>
                                <div>
                                    <label htmlFor="web">Website</label>
                                    <input id="web" type="text" placeholder="Enter URL" className="form-input" />
                                </div>
                                <div>
                                    <label className="inline-flex cursor-pointer">
                                        <input type="checkbox" className="form-checkbox" />
                                        <span className="relative text-white-dark checked:bg-none">Make this my default address</span>
                                    </label>
                                </div>
                                <div className="mt-3 sm:col-span-2">
                                    <button type="button" className="btn btn-primary">
                                        Save
                                    </button>
                                </div>
                            </div>
                        </div>
                    </form>
                    <form className="rounded-md border border-[#ebedf2] bg-white p-4 dark:border-[#191e3a] dark:bg-black">
                        <h6 className="mb-5 text-lg font-bold">Social</h6>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                            <div className="flex">
                                <div className="flex items-center justify-center rounded bg-[#eee] px-3 font-semibold ltr:mr-2 rtl:ml-2 dark:bg-[#1b2e4b]">
                                    <IconLinkedin className="h-5 w-5" />
                                </div>
                                <input type="text" placeholder="jimmy_turner" className="form-input" />
                            </div>
                            <div className="flex">
                                <div className="flex items-center justify-center rounded bg-[#eee] px-3 font-semibold ltr:mr-2 rtl:ml-2 dark:bg-[#1b2e4b]">
                                    <IconTwitter className="h-5 w-5" />
                                </div>
                                <input type="text" placeholder="jimmy_turner" className="form-input" />
                            </div>
                            <div className="flex">
                                <div className="flex items-center justify-center rounded bg-[#eee] px-3 font-semibold ltr:mr-2 rtl:ml-2 dark:bg-[#1b2e4b]">
                                    <IconFacebook className="h-5 w-5" />
                                </div>
                                <input type="text" placeholder="jimmy_turner" className="form-input" />
                            </div>
                            <div className="flex">
                                <div className="flex items-center justify-center rounded bg-[#eee] px-3 font-semibold ltr:mr-2 rtl:ml-2 dark:bg-[#1b2e4b]">
                                    <IconGithub />
                                </div>
                                <input type="text" placeholder="jimmy_turner" className="form-input" />
                            </div>
                        </div>
                    </form>
                </div>
            ) : (
                ''
            )}
            {showPaymentDetails && tabs === 'payment-details' ? (
                <div>
                    <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <div className="panel">
                            <div className="mb-5">
                                <h5 className="mb-4 text-lg font-semibold">Billing Address</h5>
                                <p>
                                    Changes to your <span className="text-primary">Billing</span> information will take effect starting with scheduled payment and will be refelected on your next
                                    invoice.
                                </p>
                            </div>
                            <div className="mb-5">
                                {addresses.map((address, index) => (
                                    <div key={address.id} className={index < addresses.length - 1 ? 'border-b border-[#ebedf2] dark:border-[#1b2e4b]' : undefined}>
                                        <div className="flex items-start justify-between py-3">
                                            <h6 className="text-[15px] font-bold text-[#515365] dark:text-white-dark">
                                                Address #{index + 1}
                                                <span className="mt-1 block text-xs font-normal text-white-dark dark:text-white-light">{addressLine(address)}</span>
                                            </h6>
                                            <div className="flex items-start justify-between ltr:ml-auto rtl:mr-auto">
                                                <button type="button" className="btn btn-dark" onClick={() => openEditAddress(address)}>
                                                    Edit
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <button type="button" className="btn btn-primary" onClick={openAddAddress}>
                                Add Address
                            </button>
                        </div>
                        <div className="panel">
                            <div className="mb-5">
                                <h5 className="mb-4 text-lg font-semibold">Payment History</h5>
                                <p>
                                    Changes to your <span className="text-primary">Payment Method</span> information will take effect starting with scheduled payment and will be refelected on your
                                    next invoice.
                                </p>
                            </div>
                            <div className="mb-5">
                                {payments.map((payment, index) => (
                                    <div key={payment.id} className={index < payments.length - 1 ? 'border-b border-[#ebedf2] dark:border-[#1b2e4b]' : undefined}>
                                        <div className="flex items-start justify-between py-3">
                                            {payment.image ? (
                                                <div className="flex-none ltr:mr-4 rtl:ml-4">
                                                    <img src={payment.image} alt="img" />
                                                </div>
                                            ) : null}
                                            <h6 className="text-[15px] font-bold text-[#515365] dark:text-white-dark">
                                                {payment.brand}
                                                <span className="mt-1 block text-xs font-normal text-white-dark dark:text-white-light">{payment.maskedNumber}</span>
                                            </h6>
                                            <div className="flex items-start justify-between ltr:ml-auto rtl:mr-auto">
                                                <button type="button" className="btn btn-dark" onClick={() => openEditPayment(payment)}>
                                                    Edit
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <button type="button" className="btn btn-primary" onClick={openAddPayment}>
                                Add Payment Method
                            </button>
                        </div>
                    </div>
                    <SettingsModal open={addressModal.open} title={addressModal.editingId ? 'Edit Billing Address' : 'Add Billing Address'} onClose={closeAddressModal} onSubmit={saveAddress}>
                        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="billingName">Name</label>
                                <input id="billingName" type="text" placeholder="Enter Name" className="form-input" value={addressModal.draft.name} onChange={(event) => updateAddressDraft('name', event.target.value)} />
                            </div>
                            <div>
                                <label htmlFor="billingEmail">Email</label>
                                <input
                                    id="billingEmail"
                                    type="email"
                                    placeholder="Enter Email"
                                    className="form-input"
                                    value={addressModal.draft.email}
                                    onChange={(event) => updateAddressDraft('email', event.target.value)}
                                />
                            </div>
                        </div>
                        <div className="mb-5">
                            <label htmlFor="billingAddress">Address</label>
                            <input
                                id="billingAddress"
                                type="text"
                                placeholder="Enter Address"
                                className="form-input"
                                value={addressModal.draft.address}
                                onChange={(event) => updateAddressDraft('address', event.target.value)}
                            />
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                                <label htmlFor="billingCity">City</label>
                                <input id="billingCity" type="text" placeholder="Enter City" className="form-input" value={addressModal.draft.city} onChange={(event) => updateAddressDraft('city', event.target.value)} />
                            </div>
                            <div>
                                <label htmlFor="billingState">State</label>
                                <select id="billingState" className="form-select text-white-dark" value={addressModal.draft.state} onChange={(event) => updateAddressDraft('state', event.target.value)}>
                                    <option value="">Choose...</option>
                                    {addressModal.draft.state && !BILLING_STATES.includes(addressModal.draft.state) ? <option value={addressModal.draft.state}>{addressModal.draft.state}</option> : null}
                                    {BILLING_STATES.map((state) => (
                                        <option key={state} value={state}>
                                            {state}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="billingZip">Zip</label>
                                <input id="billingZip" type="text" placeholder="Enter Zip" className="form-input" value={addressModal.draft.zip} onChange={(event) => updateAddressDraft('zip', event.target.value)} />
                            </div>
                        </div>
                    </SettingsModal>
                    <SettingsModal open={paymentModal.open} title={paymentModal.editingId ? 'Edit Payment Method' : 'Add Payment Method'} onClose={closePaymentModal} onSubmit={savePayment}>
                        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="payBrand">Card Brand</label>
                                <select id="payBrand" className="form-select text-white-dark" value={paymentModal.draft.brand} onChange={(event) => updatePaymentDraft('brand', event.target.value)}>
                                    <option value="">Choose...</option>
                                    {CARD_BRANDS.map((brand) => (
                                        <option key={brand} value={brand}>
                                            {brand}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="payNumber">Card Number</label>
                                <input
                                    id="payNumber"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    placeholder="Card Number"
                                    className="form-input"
                                    value={paymentModal.draft.number}
                                    onChange={(event) => updatePaymentDraft('number', event.target.value)}
                                />
                            </div>
                        </div>
                        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="payHolder">Holder Name</label>
                                <input
                                    id="payHolder"
                                    type="text"
                                    autoComplete="off"
                                    placeholder="Holder Name"
                                    className="form-input"
                                    value={paymentModal.draft.holder}
                                    onChange={(event) => updatePaymentDraft('holder', event.target.value)}
                                />
                            </div>
                            <div>
                                <label htmlFor="payCvv">CVV/CVV2</label>
                                <input
                                    id="payCvv"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    placeholder="CVV"
                                    className="form-input"
                                    value={paymentModal.draft.cvv}
                                    onChange={(event) => updatePaymentDraft('cvv', event.target.value)}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="payExp">Card Expiry</label>
                                <input
                                    id="payExp"
                                    type="text"
                                    autoComplete="off"
                                    placeholder="Card Expiry"
                                    className="form-input"
                                    value={paymentModal.draft.expiry}
                                    onChange={(event) => updatePaymentDraft('expiry', event.target.value)}
                                />
                            </div>
                        </div>
                    </SettingsModal>
                </div>
            ) : (
                ''
            )}
            {tabs === 'preferences' ? (
                <div className="switch">
                    <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Choose Theme</h5>
                            <div className="flex justify-around">
                                <div className="flex">
                                    <label className="inline-flex cursor-pointer">
                                        <input className="form-radio cursor-pointer ltr:mr-4 rtl:ml-4" type="radio" name="flexRadioDefault" defaultChecked />
                                        <span>
                                            <img className="ms-3" width="100" height="68" alt="settings-dark" src="/assets/images/settings-light.svg" />
                                        </span>
                                    </label>
                                </div>

                                <label className="inline-flex cursor-pointer">
                                    <input className="form-radio cursor-pointer ltr:mr-4 rtl:ml-4" type="radio" name="flexRadioDefault" />
                                    <span>
                                        <img className="ms-3" width="100" height="68" alt="settings-light" src="/assets/images/settings-dark.svg" />
                                    </span>
                                </label>
                            </div>
                        </div>
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Activity data</h5>
                            <p>Download your Summary, Task and Payment History Data</p>
                            <button type="button" className="btn btn-primary">
                                Download Data
                            </button>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Public Profile</h5>
                            <p>
                                Your <span className="text-primary">Profile</span> will be visible to anyone on the network.
                            </p>
                            <label className="relative h-6 w-12">
                                <input type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-pointer opacity-0" id="custom_switch_checkbox1" />
                                <span className="block h-full rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4 before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 peer-checked:bg-primary peer-checked:before:left-7 dark:bg-dark dark:before:bg-white-dark dark:peer-checked:before:bg-white"></span>
                            </label>
                        </div>
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Show my email</h5>
                            <p>
                                Your <span className="text-primary">Email</span> will be visible to anyone on the network.
                            </p>
                            <label className="relative h-6 w-12">
                                <input type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-pointer opacity-0" id="custom_switch_checkbox2" />
                                <span className="block h-full rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4  before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 peer-checked:bg-primary peer-checked:before:left-7 dark:bg-dark dark:before:bg-white-dark dark:peer-checked:before:bg-white"></span>
                            </label>
                        </div>
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Enable keyboard shortcuts</h5>
                            <p>
                                When enabled, press <span className="text-primary">ctrl</span> for help
                            </p>
                            <label className="relative h-6 w-12">
                                <input type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-pointer opacity-0" id="custom_switch_checkbox3" />
                                <span className="block h-full rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4  before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 peer-checked:bg-primary peer-checked:before:left-7 dark:bg-dark dark:before:bg-white-dark dark:peer-checked:before:bg-white"></span>
                            </label>
                        </div>
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Hide left navigation</h5>
                            <p>
                                Sidebar will be <span className="text-primary">hidden</span> by default
                            </p>
                            <label className="relative h-6 w-12">
                                <input type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-pointer opacity-0" id="custom_switch_checkbox4" />
                                <span className="block h-full rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4  before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 peer-checked:bg-primary peer-checked:before:left-7 dark:bg-dark dark:before:bg-white-dark dark:peer-checked:before:bg-white"></span>
                            </label>
                        </div>
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Advertisements</h5>
                            <p>
                                Display <span className="text-primary">Ads</span> on your dashboard
                            </p>
                            <label className="relative h-6 w-12">
                                <input type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-pointer opacity-0" id="custom_switch_checkbox5" />
                                <span className="block h-full rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4  before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 peer-checked:bg-primary peer-checked:before:left-7 dark:bg-dark dark:before:bg-white-dark dark:peer-checked:before:bg-white"></span>
                            </label>
                        </div>
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Social Profile</h5>
                            <p>
                                Enable your <span className="text-primary">social</span> profiles on this network
                            </p>
                            <label className="relative h-6 w-12">
                                <input type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-pointer opacity-0" id="custom_switch_checkbox6" />
                                <span className="block h-full rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4  before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 peer-checked:bg-primary peer-checked:before:left-7 dark:bg-dark dark:before:bg-white-dark dark:peer-checked:before:bg-white"></span>
                            </label>
                        </div>
                    </div>
                </div>
            ) : (
                ''
            )}
            {tabs === 'danger-zone' ? (
                <div className="switch">
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                        <div className="panel space-y-5">
                            <h5 className="mb-4 text-lg font-semibold">Purge Cache</h5>
                            <p>Remove the active resource from the cache without waiting for the predetermined cache expiry time.</p>
                            <button className="btn btn-secondary">Clear</button>
                        </div>
                    </div>
                </div>
            ) : (
                ''
            )}
        </div>
    );
};

export default ComponentsUsersAccountSettingsTabs;
