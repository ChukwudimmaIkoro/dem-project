import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

// Supabase's admin listUsers has no server-side email filter, so page through
// and match client-side. Fine at alpha-stage user counts.
export async function POST(req: NextRequest) {
  const { email } = await req.json();
  if (!email || typeof email !== 'string') {
    return NextResponse.json({ error: 'Email required' }, { status: 400 });
  }
  const target = email.trim().toLowerCase();

  let page = 1;
  const perPage = 1000;
  for (;;) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const match = data.users.find(u => u.email?.toLowerCase() === target);
    if (match) {
      return NextResponse.json({ exists: true, confirmed: !!match.email_confirmed_at });
    }
    if (data.users.length < perPage) break;
    page += 1;
  }

  return NextResponse.json({ exists: false, confirmed: false });
}
