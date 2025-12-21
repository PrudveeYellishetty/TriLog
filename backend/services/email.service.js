import nodemailer from 'nodemailer';
import crypto from 'crypto';

const createTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: false, // true for 465, false for other ports
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

export const generateVerificationToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

export const sendVerificationEmail = async (user, token) => {
  const transporter = createTransporter();
  const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${token}`;

  const mailOptions = {
    from: `"${process.env.APP_NAME || 'TriLog'}" <${process.env.SMTP_USER}>`,
    to: user.email,
    subject: 'Verify Your Email Address',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #2F6D2F 0%, #255B25 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
            .button { display: inline-block; padding: 12px 30px; background: #2F6D2F; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
            .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Welcome to TriLog!</h1>
            </div>
            <div class="content">
              <p>Hi ${user.name || 'there'},</p>
              <p>Thank you for signing up! Please verify your email address to activate your account and start tracking your daily progress.</p>
              <div style="text-align: center;">
                <a href="${verificationUrl}" class="button">Verify Email Address</a>
              </div>
              <p>Or copy and paste this link into your browser:</p>
              <p style="word-break: break-all; color: #2F6D2F;">${verificationUrl}</p>
              <p><strong>This link will expire in 24 hours.</strong></p>
              <p>If you didn't create an account, you can safely ignore this email.</p>
            </div>
            <div class="footer">
              <p>&copy; ${new Date().getFullYear()} TriLog. All rights reserved.</p>
            </div>
          </div>
        </body>
      </html>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`Verification email sent to ${user.email}`);
    return { success: true };
  } catch (error) {
    console.error('Error sending verification email:', error);
    throw new Error('Failed to send verification email');
  }
};

export const sendWelcomeEmail = async (user) => {
  const transporter = createTransporter();

  const mailOptions = {
    from: `"${process.env.APP_NAME || 'TriLog'}" <${process.env.SMTP_USER}>`,
    to: user.email,
    subject: 'Welcome to TriLog - Your Journey Begins!',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #2F6D2F 0%, #255B25 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
            .feature { margin: 15px 0; padding: 15px; background: white; border-left: 4px solid #2F6D2F; }
            .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>🎉 Welcome to TriLog!</h1>
            </div>
            <div class="content">
              <p>Hi ${user.name || 'there'},</p>
              <p>Your email has been verified successfully! You're all set to start your daily tracking journey.</p>
              
              <h3>Here's what you can do:</h3>
              
              <div class="feature">
                <strong>📝 Daily Entries</strong>
                <p>Log your daily activities and what you learned.</p>
              </div>
              
              <div class="feature">
                <strong>🤝 Shared Goals</strong>
                <p>Collaborate with friends on goals and keep each other accountable.</p>
              </div>
              
              <div class="feature">
                <strong>📊 Analytics Dashboard</strong>
                <p>View your progress with detailed metrics, activity heatmap, and insights.</p>
              </div>
              
              <div class="feature">
                <strong>🔄 Revision System</strong>
                <p>Schedule and manage revisions using spaced repetition for better retention.</p>
              </div>
              
              <div class="feature">
                <strong>📅 Calendar View</strong>
                <p>Visualize your progress over time with color-coded completion status.</p>
              </div>
              
              <p style="margin-top: 30px;">Ready to get started? Log in and create your first entry!</p>
              
              <p>If you have any questions or need help, feel free to reach out.</p>
              
              <p>Happy tracking! 🚀</p>
            </div>
            <div class="footer">
              <p>&copy; ${new Date().getFullYear()} TriLog. All rights reserved.</p>
            </div>
          </div>
        </body>
      </html>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`Welcome email sent to ${user.email}`);
    return { success: true };
  } catch (error) {
    console.error('Error sending welcome email:', error);
    // Don't throw error for welcome email - it's not critical
    return { success: false, error: error.message };
  }
};

export const sendPasswordResetEmail = async (user, token) => {
  const transporter = createTransporter();
  const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${token}`;

  const mailOptions = {
    from: `"${process.env.APP_NAME || 'TriLog'}" <${process.env.SMTP_USER}>`,
    to: user.email,
    subject: 'Reset Your Password',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #2F6D2F 0%, #255B25 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
            .button { display: inline-block; padding: 12px 30px; background: #2F6D2F; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
            .warning { background: #fff3cd; border: 1px solid #ffc107; padding: 10px; border-radius: 5px; margin: 20px 0; }
            .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Reset Your Password</h1>
            </div>
            <div class="content">
              <p>Hi ${user.name || 'there'},</p>
              <p>We received a request to reset your password. Click the button below to create a new password:</p>
              <div style="text-align: center;">
                <a href="${resetUrl}" class="button">Reset Password</a>
              </div>
              <p>Or copy and paste this link into your browser:</p>
              <p style="word-break: break-all; color: #2F6D2F;">${resetUrl}</p>
              <div class="warning">
                <strong>⚠️ Security Notice:</strong>
                <ul style="margin: 10px 0;">
                  <li>This link will expire in 1 hour</li>
                  <li>If you didn't request this, please ignore this email</li>
                  <li>Your password will remain unchanged</li>
                </ul>
              </div>
            </div>
            <div class="footer">
              <p>&copy; ${new Date().getFullYear()} TriLog. All rights reserved.</p>
            </div>
          </div>
        </body>
      </html>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`Password reset email sent to ${user.email}`);
    return { success: true };
  } catch (error) {
    console.error('Error sending password reset email:', error);
    throw new Error('Failed to send password reset email');
  }
};

export const sendFriendInvitationEmail = async ({ email, invitedBy, invitedByEmail, invitationToken, invitationUrl }) => {
  const transporter = createTransporter();

  const mailOptions = {
    from: `"${process.env.APP_NAME || 'TriLog'}" <${process.env.SMTP_USER}>`,
    to: email,
    subject: `${invitedBy} invited you to join TriLog!`,
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #2F6D2F 0%, #255B25 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
            .button { display: inline-block; padding: 12px 30px; background: #2F6D2F; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
            .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
            .feature { background: white; padding: 15px; margin: 10px 0; border-left: 4px solid #2F6D2F; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>You're Invited to TriLog! 🎯</h1>
            </div>
            <div class="content">
              <p>Hi there,</p>
              <p><strong>${invitedBy}</strong> (${invitedByEmail}) has invited you to join <strong>TriLog</strong>, a 3-point daily tracker app that helps you build better habits through reflection and spaced repetition.</p>
              
              <p>Click the button below to create your account and start tracking:</p>
              <div style="text-align: center;">
                <a href="${invitationUrl}" class="button">Accept Invitation & Create Account</a>
              </div>
              
              <h3>What can you do on TriLog?</h3>
              
              <div class="feature">
                <strong>📝 Daily 3-Point Tracking</strong>
                <p>Record what you completed, what you learned, and what you'll revise later.</p>
              </div>
              
              <div class="feature">
                <strong>🧠 Spaced Repetition</strong>
                <p>Automatically scheduled revisions at 1, 3, and 7-day intervals for better retention.</p>
              </div>
              
              <div class="feature">
                <strong>👥 Connect with Friends</strong>
                <p>See how your friends are progressing and compete on the leaderboard!</p>
              </div>
              
              <div class="feature">
                <strong>📊 Analytics & Insights</strong>
                <p>Track your productivity with detailed charts and insights.</p>
              </div>
              
              <p>Once you create your account, ${invitedBy} will automatically be added as your friend!</p>
              
              <p style="color: #666; font-size: 0.9rem;">Link expires in 7 days. If you have any questions, feel free to reply to this email.</p>
            </div>
            <div class="footer">
              <p>&copy; ${new Date().getFullYear()} TriLog. All rights reserved.</p>
            </div>
          </div>
        </body>
      </html>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`Friend invitation email sent to ${email}`);
    return { success: true };
  } catch (error) {
    console.error('Error sending friend invitation email:', error);
    throw new Error('Failed to send friend invitation email');
  }
};

/**
 * Send daily task summary email
 * @param {Object} user - User object
 * @param {Object} data - Task data { todayTasks, missedTasks, pendingRevisions }
 */
export const sendDailyTaskSummary = async (user, { todayTasks, missedTasks, pendingRevisions }) => {
  const status = getEmailConfigStatus();
  if (!status.enabled || !status.ok) {
    console.log('Email sending skipped: Configuration incomplete or disabled');
    return { success: false, error: 'Email configuration incomplete' };
  }

  const totalTasks = todayTasks.length + missedTasks.length + pendingRevisions.length;
  if (totalTasks === 0) return { success: true, skipped: true };

  const mailOptions = {
    from: `"${process.env.APP_NAME || 'TriLog'}" <${process.env.SMTP_USER}>`,
    to: user.email,
    subject: `Action Required: You have ${totalTasks} pending items for today`,
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f4f4f4; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #2F6D2F 0%, #255B25 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #ffffff; padding: 30px; border-radius: 0 0 10px 10px; }
            .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
            .btn { display: inline-block; padding: 12px 24px; background-color: #2F6D2F; color: white; text-decoration: none; border-radius: 5px; margin-top: 20px; font-weight: bold; }
            .stat-box { background: #f8f9fa; padding: 15px; border-radius: 8px; margin-bottom: 20px; text-align: center; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>☀️ Good Morning, ${user.name.split(' ')[0]}!</h1>
            </div>
            <div class="content">
              <p>You have tasks waiting for your attention today.</p>
              
              <div class="stat-box">
                <p style="font-size: 1.2em; margin: 0;">
                  You have <strong>${totalTasks} items</strong> to review.
                </p>
                <p style="color: #666; font-size: 0.9em; margin-top: 5px;">
                  (Includes missed tasks and scheduled revisions)
                </p>
              </div>

              <p>Please log in to TriLog to allocate time for your revisions and reschedule any missed tasks.</p>
              
              <div style="text-align: center;">
                <a href="${process.env.CLIENT_URL || 'http://localhost:3000'}/schedule" class="btn">Check My Tasks</a>
              </div>
            </div>
            <div class="footer">
              <p>&copy; ${new Date().getFullYear()} TriLog. All rights reserved.</p>
            </div>
          </div>
        </body>
      </html>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`Daily summary email sent to ${user.email}`);
    return { success: true };
  } catch (error) {
    console.error('Error sending daily summary email:', error);
    return { success: false, error: error.message };
  }
};
