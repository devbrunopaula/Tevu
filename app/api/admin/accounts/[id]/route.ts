import { NextResponse } from 'next/server';

export async function DELETE() {
    return NextResponse.json({ error: 'Accounts cannot be deleted. Deactivate the account instead.' }, { status: 405 });
}

export async function GET() {
    return NextResponse.json({ error: 'Use the Admin Console to view accounts.' }, { status: 405 });
}
