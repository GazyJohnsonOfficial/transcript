# TTU Transcript Request System

## 1. Purpose

The TTU Transcript Request System is a secure online coordination platform for students and graduates who need official academic transcripts from Takoradi Technical University (TTU). It provides a formal, traceable process through which applicants can submit requests, pay for the service, monitor progress, and receive the completed transcript through either a digital or physical delivery channel.

The system is designed to reduce uncertainty in the transcript request process. Instead of relying on informal conversations, scattered documents, or unrecorded handoffs, the platform creates a single accountable record for every request. It supports applicants, the authorized host who works on behalf of the university, and administrators who manage the platform.

The platform does not replace the university’s official transcript process. It provides an administrative and customer-service layer around that process. The host remains responsible for verifying academic records, collecting the transcript from the university, and managing its delivery.

## 2. Core Problem

Students and graduates often face difficulty obtaining transcripts because the process involves multiple stages, personal interaction, document verification, payment, and delivery. These stages may be difficult to track, and the applicant may lack confirmation about whether the request has been received, is being processed, or has been completed.

The system addresses this problem by providing:

- A clear request process.
- A consistent set of required information.
- A central record of each order.
- A visible status timeline.
- Secure storage for sensitive documents.
- A controlled payment process.
- A structured handoff between the applicant and the university representative.
- A formal record of every operational decision.

## 3. System Scope

The system supports three major categories of work:

1. **Applicant services**
   - Account creation and authentication.
   - Transcript request submission.
   - Payment initiation and confirmation.
   - Request tracking.
   - Document and status communication.
   - Cancellation and support requests.

2. **Host services**
   - Review of the applicant work queue.
   - Verification of student records.
   - Monitoring of the university processing stage.
   - Collection of the transcript.
   - Digital scan upload.
   - Courier selection and dispatch.
   - Management of issues and exceptions.

3. **Administrative services**
   - Management of transcript types and prices.
   - Management of delivery rates.
   - Payment refunds.
   - System monitoring and oversight.
   - Access control and account administration.

## 4. Stakeholders

### Applicants

Applicants are students, graduates, or authorized representatives who need a transcript. They may request an academic transcript, an English proficiency letter, or a foreign transcript.

Their responsibilities include:

- Providing accurate personal and academic information.
- Supplying the required identification document.
- Giving a valid reason for the request or supporting letter.
- Completing payment.
- Providing accurate delivery information where applicable.
- Reviewing status updates and responding to requests for clarification.

### Host

The host is the single authorized representative responsible for coordinating the request with TTU. The host acts as the main operational link between the applicant and the university.

The host is responsible for:

- Confirming that the applicant’s academic information is valid.
- Visiting the university to collect the transcript.
- Reporting the university’s processing status.
- Uploading scanned digital copies when required.
- Recording courier details for physical delivery.
- Raising and resolving issues.
- Maintaining a complete operational record.

The system limits the platform to one host account so that responsibility remains clear and accountable.

### Administrators

Administrators supervise the platform and manage its business configuration and exceptional financial cases. They can review records, control access, manage transcript pricing and delivery fees, and process refunds when a request is cancelled or cannot be completed.

### Payment Provider

The payment provider is responsible for validating and settling payments. The platform relies on the provider’s transaction confirmation rather than accepting payment success from the applicant’s browser.

### Email and Notification Service

The platform uses email notifications to communicate changes in order status. These notifications provide applicants with timely updates and help them understand the current stage of their request.

## 5. User Roles and Access

The system defines three principal user roles:

- **Applicant:** A public user who can create an account, submit requests, pay, and view personal orders.
- **Host:** An authorized operational user who can manage the work queue and move requests through the university process.
- **Admin:** A privileged user who can manage the platform, configure business information, and handle refunds.

Each role has a different set of permissions. Applicants can only access their own requests, while the host and administrator can access the operational queue. The system also enforces the appropriate action at each stage of the workflow.

## 6. Transcript Types

The platform supports three main transcript services:

### Academic Transcript

An academic transcript provides a formal record of the applicant’s academic studies. It may be required for further education, employment, professional registration, or application to another institution.

### English Proficiency Letter

An English proficiency letter is used when an applicant needs official confirmation of their English language ability. It is commonly requested for international education or immigration-related purposes.

### Foreign Transcript

A foreign transcript is requested for use outside Ghana or for a receiving institution in another country. The applicant must provide the destination institution and country because the transcript may need to be prepared or sent according to special requirements.

## 7. Student and Request Information

Every transcript request contains information that helps the host identify and locate the correct academic record. This information includes:

- The applicant’s full name as recorded by the university.
- Student or index number.
- The request type, such as HND, Degree, Top-up, Regular, Evening, or Weekend.
- The programme studied.
- The department, where available.
- The applicant’s current status, such as continuing student or graduate.
- The year of admission and, where applicable, the year of completion.
- Contact details.
- The reason for the request.
- A supporting letter or document when required.
- A valid identification document.
- The destination details for foreign transcripts.

This information is important because the university representative must be able to distinguish the correct student record and understand why the transcript is required.

## 8. Request Validation

The platform requires every request to meet a minimum standard before it can proceed. A request must include:

- A valid identification document.
- A written reason or supporting letter.
- Accurate student information.
- A valid transcript type.
- A payment amount that matches the selected service.
- A valid delivery choice where physical delivery is requested.

The written reason must be sufficiently detailed, while a supporting letter may be used where a written explanation is not provided. Uploads are checked for acceptable format and size so that malformed or excessively large files cannot disrupt the system.

The platform therefore treats transcript requests as potentially sensitive records and requires documented evidence before moving the request into the operational queue.

## 9. Pricing and Quoting

The price of a transcript is determined by the platform’s business configuration rather than by the applicant alone. The total amount depends on:

- The selected transcript type.
- The number of copies requested.
- The selected delivery method.
- The destination region for courier delivery.
- The applicable delivery fee.

The transcript fee is multiplied by the number of copies. A digital request normally includes the transcript fee only, while a courier request includes both the transcript fee and the regional delivery fee.

The price is calculated on the server and recorded when the order is created. This ensures that later changes to the official price list do not alter the cost of an existing request. The applicant receives a quote before payment, and the recorded amount is the amount used for payment verification.

## 10. Delivery Options

The system supports two delivery methods.

### Digital Delivery

A digital transcript is delivered as a scanned PDF. The applicant can access the completed document through the secure portal after the host confirms that the scan has been uploaded.

Digital delivery is appropriate for applicants who can receive and store the transcript electronically.

### Courier Delivery

A courier delivery provides a physical copy. The applicant supplies the recipient name, contact details, city, region, and delivery address. The host records the courier or delivery company and its tracking number.

Courier delivery is available according to the delivery rates configured for each region. The system calculates the additional delivery time and charges the applicable regional fee.

## 11. Order Lifecycle

Every transcript request moves through a controlled lifecycle. The lifecycle is designed to preserve transparency, prevent unauthorized transitions, and create a record of each action.

### Awaiting Payment

The request is created in the awaiting-payment state. The applicant may review the quote and complete payment through the payment provider.

### Paid

Payment is confirmed only after the payment provider validates the transaction. The system checks the transaction amount and currency before marking the order as paid.

### Verifying

The host begins verification of the applicant’s identity, academic details, and supporting documents. This stage represents the first official university-related action.

### Processing

The transcript is being processed by the university. The host monitors the request and records progress as the work moves forward.

### Collected

The transcript has been collected from the university. For digital delivery, the host must upload a scanned PDF. For courier delivery, the transcript is prepared for dispatch.

### Dispatched

The physical transcript has been handed to the courier or delivery service. The system records the courier information and tracking number.

### Completed

The request has reached its final outcome. A digital transcript is available for download, while a courier request has reached the applicant or delivery destination.

### Issue

A request may be placed into an issue state when information is missing, the university cannot complete the work, or another exception occurs. The host must provide an explanation so that the applicant understands what needs to be resolved.

The issue state is not a final state. The host may resume the request from the previous stage, cancel it, or refund the payment after administrative approval.

### Cancelled

A request may be cancelled before payment or after a genuine operational problem. The applicant may cancel an unpaid request, while administrators may cancel requests during exceptional circumstances.

### Refunded

A refunded request has had its payment returned to the applicant through the payment provider. The refunded state is final.

## 12. Status Governance

The workflow is governed by explicit rules. A status can only move to another status when that transition is authorized by the current stage and the user’s role.

The system prevents arbitrary changes and ensures that the process follows a logical sequence. For example, a request cannot move directly from awaiting payment to processing without first being confirmed as paid. Similarly, a digital request cannot be marked complete without a valid scanned transcript.

Every status change is recorded in a status history. This history provides a complete timeline showing:

- The previous status.
- The new status.
- The user who changed it.
- The time of the change.
- Any note explaining the decision.

The status history is the system’s primary audit record. It helps applicants understand progress, supports host accountability, and allows administrators to investigate discrepancies.

## 13. Payment Model

Payment is a separate administrative event within the order lifecycle. The applicant initiates payment through the payment provider, but the platform independently verifies the payment before changing the request status.

The payment process includes the following principles:

- The applicant cannot directly mark an order as paid.
- The platform verifies the transaction with the payment provider.
- The transaction amount and currency must match the recorded order amount.
- Repeated verification must not create duplicate payment effects.
- Payment confirmation is linked to the specific order and tracking code.
- The applicant’s payment details are protected and are not exposed to the host unnecessarily.

A successful payment creates a stable record of the financial transaction. If the payment is invalid, failed, or reversed, the order remains in a state that allows the applicant to resolve the issue or retry the payment.

Refunds are handled through a separate administrative process. A refund may only be requested for an order that has been cancelled or flagged with an issue and that has a successful payment record. The payment provider must confirm the refund before the order is marked as refunded.

## 14. Applicant Journey

The applicant’s experience begins with account registration. The applicant can sign in using an email address and password, view available transcript types, and obtain a price quote.

The applicant then:

1. Selects the transcript type.
2. Specifies the number of copies.
3. Selects digital or courier delivery.
4. Provides the student and academic information.
5. Uploads the identity and supporting documents.
6. Reviews the calculated price and expected completion period.
7. Completes payment.
8. Tracks the request from the applicant dashboard.
9. Receives status updates by email.
10. Downloads the completed transcript when digital delivery is available.

The applicant can review the request history and identify the current stage, any progress, and any special instructions from the host.

## 15. Host Journey

The host receives a work queue containing paid requests. The queue can be filtered by status, name, or tracking code.

For each request, the host reviews the applicant’s identity, transcript type, academic details, reason, supporting documents, and delivery information. The host then moves the request through the appropriate stages.

The host may:

- Confirm the applicant’s academic records.
- Start university verification.
- Mark the request as processing.
- Confirm collection from the university.
- Upload a digital scan.
- Record a courier and tracking number.
- Mark the request as completed.
- Raise an issue when the request cannot proceed normally.

The host’s actions are limited by the current workflow and by the role assigned to the account. This prevents the host from skipping required stages or changing a completed request without an appropriate process.

## 16. Administrative Journey

Administrators manage the platform’s business rules and exceptional cases. They may configure active transcript types and delivery rates, review platform activity, and process refunds.

Administration is not intended to replace the host’s operational responsibility. It provides oversight, financial control, and the ability to resolve unusual cases that cannot be handled through the normal workflow.

## 17. Communication and Notifications

The system communicates important changes to applicants through email. Each notification identifies the request, describes the new status, and provides relevant context when needed.

Status notifications may include:

- The confirmation that payment was received.
- The start of university verification.
- The beginning of transcript processing.
- The collection of the transcript.
- The dispatch of a physical copy.
- The completion of the request.
- The need for applicant attention.
- The cancellation or refund of the request.

Notifications are designed to keep applicants informed without requiring them to contact the host repeatedly. If email delivery fails, the status update remains intact, and the applicant can still view the current state through the platform.

## 18. Security and Confidentiality

The system handles highly sensitive personal and academic information. Identity documents, supporting letters, transcript scans, contact details, academic records, and payment data must be protected throughout the system.

The security model therefore includes:

- Role-based access control.
- Secure authentication and session management.
- Protected storage for confidential documents.
- Restricted access to private files.
- Validation of file type and size.
- Verification of payment transactions on the server.
- Signed payment webhook validation.
- Rate limits for sensitive operations.
- Password recovery that does not reveal whether an account exists.
- One-time and expiring password-reset links.
- Secure handling of refresh sessions.
- Controlled access to private documents and records.

Sensitive documents are not published through public links. They are made available only to the applicant after completion or to authorized staff who need to review the request.

The platform should also follow applicable Ghanaian data protection requirements, including responsible collection, access control, retention, secure storage, and appropriate handling of personal information.

## 19. Data Integrity and Auditability

The system relies on consistent records to preserve confidence in the process. Each order contains the details needed to identify the request, calculate its cost, track its progress, and support delivery.

The most important integrity principles are:

- Prices are captured at the time of ordering.
- Payment outcomes are verified independently.
- Status changes are controlled and recorded.
- Documents are linked to the correct order.
- Courier information is stored with the delivery record.
- Refunds are recorded as separate payment events.
- The host cannot alter the final price of an existing order.
- The applicant cannot modify another person’s request.

These principles allow the platform to remain reliable even when multiple users interact with the same request over time.

## 20. Operational Model

The operational model is based on a hybrid approach. The applicant interacts digitally, while the host performs university-side work manually.

This arrangement is appropriate because the system cannot directly access TTU’s academic records or complete the university’s internal processes. The host acts as the operational bridge and is responsible for ensuring that the university receives the correct request and delivers the required transcript.

The platform therefore supports human coordination rather than fully automated academic processing. Its value lies in making that coordination consistent, visible, and accountable.

## 21. Business Rules

The business rules establish the boundaries of the system and protect applicants, the host, and the university.

The main rules are:

- Only authorized users may access operational records.
- An applicant may access only their own requests.
- A request must be paid before it enters the operational queue.
- A payment must be confirmed by the payment provider before the order is marked paid.
- A request must follow the approved workflow.
- A digital request must include a valid scan before it can be completed.
- A courier request must include delivery information and courier details.
- An issue must include a reason for the delay or problem.
- A refund requires an approved administrative process.
- Price changes cannot alter the price already recorded for an order.
- Sensitive files cannot be accessed through public links.

## 22. System Boundaries

The application is not a complete university information system. Its boundaries are defined by the responsibilities it supports.

The platform manages:

- Applicant registration.
- Transcript request submission.
- Pricing and payment.
- Status tracking.
- Documentation and file storage.
- Host operational coordination.
- Notifications and administrative oversight.

The platform does not independently manage:

- TTU student records.
- University approval processes.
- Transcript production.
- University staffing or authorization.
- Physical courier operations.
- The payment provider’s own transaction management.

This distinction is important. The system provides a controlled front end and operational record, while TTU and the host remain responsible for the actual academic verification and transcript production.

## 23. Reliability and Recovery

The system is designed to remain useful even when operational events are delayed or interrupted. Payment verification is made idempotent so that repeated attempts do not create duplicate order changes. Status transitions are recorded as atomic operations, and notification failures do not erase the recorded status.

The platform should maintain:

- Regular backups of the database and stored files.
- Clear recovery procedures for lost access or data.
- Monitoring for failed payments and notification errors.
- Alerts for repeated status errors or unauthorized access.
- A documented process for restoring the service after an outage.

Reliability is essential because transcript requests are time-sensitive and financial transactions must remain traceable.

## 24. User Experience Principles

The user interface is intended to be clear and accessible. Applicants should be able to understand their current request without technical knowledge, while the host should be able to review and act on a large queue efficiently.

The main experience principles are:

- Simple account access.
- Clear request submission.
- Transparent pricing.
- Visible status progress.
- Accessible forms and error messages.
- Secure access to personal documents.
- A focused work queue for the host.
- Clear warnings before destructive or financial actions.

The interface should make the next action obvious without hiding the history of previous decisions.

## 25. Business Value

The system creates value in three ways.

### For Applicants

It reduces uncertainty, improves visibility, and provides a consistent way to submit requests and receive updates.

### For the Host

It creates an organized work queue, provides complete student details, and preserves a clear record of every action.

### For the Institution

It provides a controlled record of requests, supports consistent pricing, reduces manual administration, and improves accountability.

## 26. Key Risks and Controls

| Risk | Control |
|---|---|
| Incorrect student identity | Required identity and academic details, host verification |
| Unauthorized access | Role-based permissions and secure sessions |
| Payment manipulation | Server-side verification and payment-provider confirmation |
| Duplicate payment effects | Idempotent transaction handling |
| Missing documents | Required-upload validation and host review |
| Incorrect price | Server-side calculation and price snapshot |
| Lost status updates | Persistent status history and email notifications |
| Unauthorized file access | Private storage and restricted download permissions |
| Delayed transcript processing | Explicit status stages and host action tracking |
| Financial disputes | Payment records, verified refunds, and administrative review |
| Data loss | Database backups, file backups, and controlled retention |

## 27. Future Direction

The system can continue to evolve as the needs of TTU and its applicants change. Potential improvements include:

- Automated reminders for pending requests.
- SMS notifications for status updates.
- More advanced reporting and performance analysis.
- Integration with the university’s official student and transcript systems.
- More automated document verification.
- Private cloud or object storage for large document volumes.
- A formal administrative dashboard for reports and financial reconciliation.
- Notification systems for missing documents and delayed requests.
- A longer-term integration with national courier or delivery services.

Any future development should preserve the current principles of authorization, data protection, auditability, payment verification, and transparent status management.

## 28. Summary

The TTU Transcript Request System is a secure service platform that connects applicants with an authorized host and provides a controlled process for obtaining official transcripts. It supports academic, English proficiency, and foreign transcript requests, offers digital and courier delivery, manages payment and refund activity, and maintains a complete record of every request.

Its central purpose is to make transcript requests easier to submit, easier to track, and easier to complete while protecting sensitive information and maintaining clear accountability. The platform succeeds when applicants can see progress, the host can manage work efficiently, and administrators can maintain reliable financial and operational control.
