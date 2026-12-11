/**
 * Keep individual uploads comfortably below the 4.5 MB function request cap.
 * Server Actions carry multipart framing in addition to the file, so a file at
 * the platform ceiling is not a safely accepted request.
 */
export const MAX_SERVER_ACTION_UPLOAD_BYTES = 4 * 1024 * 1024;
