import { supabase } from '../supabaseClient';
import { toast } from 'react-toastify';

/**
 * Wraps a Supabase action with error handling and toast notifications.
 * @param {Function} action - Async function that performs a Supabase operation.
 * @returns {Function} A new function that executes the action with error handling.
 */
export const withSupabase = (action) => async (...args) => {
  try {
    const response = await action(...args);
    if (response.error) {
      console.error('Supabase error:', response.error);
      toast.error(`Supabase error: ${response.error.message}`);
      return null;
    }
    return response;
  } catch (err) {
    console.error('Unexpected error:', err);
    toast.error(`Unexpected error: ${err.message || err}`);
    return null;
  }
};

/**
 * Validates that required fields are present and not empty in the data object.
 * @param {Object} data - The data object to validate.
 * @param {Array<string>} requiredFields - Array of field names that are required.
 * @throws {Error} If any required field is missing or empty.
 */
export const validateForm = (data, requiredFields) => {
  for (const field of requiredFields) {
    if (!data.hasOwnProperty(field) || data[field] === undefined || data[field] === null || data[field] === '') {
      throw new Error(`O campo "${field}" é obrigatório.`);
    }
  }
};