package com.attendance.email;

/**
 * Sends transactional emails over an HTTPS API.
 */
public interface EmailSender {

    void send(EmailMessage message);
}
