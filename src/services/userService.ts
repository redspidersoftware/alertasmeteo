import { supabase } from '../lib/supabase';
import type { UserData } from '../types';
export type { UserData };


// Validation logic remains the same
export const validateEmail = (email: string): boolean => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

export const validatePhone = (phone: string): boolean => {
    return /^(\+34|0034|34)?[6789]\d{8}$/.test(phone.replace(/\s/g, ''));
};

export const validatePostalCode = (cp: string): boolean => {
    if (!/^\d{5}$/.test(cp)) return false;
    const province = parseInt(cp.substring(0, 2), 10);
    return province >= 1 && province <= 52;
};

// --- SUPABASE INTEGRATION ---

export const saveUser = async (userData: UserData, password: string): Promise<void> => {
    // Sign Up the user in Supabase Auth
    // Password is a dedicated field, separate from phone
    // IMPORTANT: The profile is now created automatically by a Database Trigger in Supabase!

    const { error: authError } = await supabase.auth.signUp({
        email: userData.email,
        password: password,
        options: {
            emailRedirectTo: window.location.origin,
            data: {
                name: userData.name,
                phone: userData.phone,
                postal_code: userData.postalCode,
                language: userData.language || 'es',
                preferred_severities: ['yellow', 'orange', 'red', 'green'],
                preferred_event_types: [],
                daily_forecast: true
            }
        }
    });

    if (authError) {
        console.error("Signup error:", authError);
        throw new Error(authError.message);
    }
};

// NOTE: getUsers() was removed together with the RLS policy
// "Allow all auth users to read all profiles". Listing all users from the
// client is not allowed anymore; the admin panel uses the Edge Function
// "admin-api" (Service Role) instead.

export const getUserProfile = async (uid: string): Promise<UserData | null> => {
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', uid)
        .single();

    if (error || !data) return null;

    return {
        id: data.id,
        name: data.name,
        email: data.email,
        phone: data.phone,
        postalCode: data.postal_code,
        language: data.language,
        isVerified: data.is_verified,
        preferredSeverities: data.preferred_severities || ['yellow', 'orange', 'red', 'green'],
        preferredEventTypes: data.preferred_event_types || [],
        dailyForecast: data.daily_forecast ?? true
    };
};

export const updateUser = async (uid: string, userData: Partial<UserData>): Promise<void> => {
    // 1. Update public.users table
    const updateData: Record<string, unknown> = {};
    if (userData.name !== undefined) updateData.name = userData.name;
    if (userData.phone !== undefined) updateData.phone = userData.phone;
    if (userData.postalCode !== undefined) updateData.postal_code = userData.postalCode;
    if (userData.language !== undefined) updateData.language = userData.language;
    if (userData.preferredSeverities !== undefined) updateData.preferred_severities = userData.preferredSeverities;
    if (userData.preferredEventTypes !== undefined) updateData.preferred_event_types = userData.preferredEventTypes;
    if (userData.dailyForecast !== undefined) updateData.daily_forecast = userData.dailyForecast;

    const { error: dbError } = await supabase
        .from('users')
        .update(updateData)
        .eq('id', uid);

    if (dbError) {
        console.error("Error updating user profile:", dbError);
        throw new Error(dbError.message);
    }

    // Note: Phone is now a contact-only field. Password is managed
    // exclusively by Supabase Auth (via login/reset password flows).

    // 3. Send confirmation email via Edge Function
    // We fetch the latest name/email to ensure accuracy
    const { data: finalUser } = await supabase
        .from('users')
        .select('name, email')
        .eq('id', uid)
        .single();

    if (finalUser) {
        console.log("[userService] Triggering email confirmation for:", finalUser.email);
        const { data, error: funcError } = await supabase.functions.invoke('send-confirmation', {
            body: {
                email: finalUser.email,
                name: finalUser.name,
                appUrl: window.location.origin,
                preferences: {
                    preferredSeverities: userData.preferredSeverities,
                    preferredEventTypes: userData.preferredEventTypes,
                    dailyForecast: userData.dailyForecast ?? true
                }
            }
        });

        if (funcError) {
            console.error("[userService] Error invoking send-confirmation:", funcError);
        } else {
            console.log("[userService] send-confirmation response:", data);
        }
    }
};

// NOTE: verifyUser() was removed together with the RLS policy
// "Allow all auth users to read all profiles". It looked up arbitrary users
// by email from the client (and could mark them verified), which is unsafe.
// Email verification is handled by the Supabase Auth confirm flow.
