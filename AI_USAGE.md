# AI Usage Disclosure — AgriSense

## 1. Overview

AI-assisted development tools were used throughout the development of AgriSense to support planning, architecture, implementation, debugging, review, and documentation.

The main tools used were:

- **DeepSeek:** Primary AI development assistant, used to generate code, propose implementation approaches, help structure features, troubleshoot errors, and produce technical documentation.
- **Claude:** Used as a secondary assistant to review generated code, discuss implementation quality, identify potential issues, and suggest improvements.
- **Stitch (Google):** Used to explore UI design concepts and generate visual references for the Angular frontend.

Due to the limited development time, I relied heavily on AI-assisted development and iterative prompting. Some parts of the project involved what is commonly called "vibe coding": describing the required functionality, generating implementation suggestions, integrating the results, and iteratively fixing issues.

This means that not every part of the code was independently written line by line. AI-generated code and suggestions were reviewed and adapted where possible, but the level of manual review and refinement was not uniform across every component.

---

## 2. Development Workflow and Phase Breakdown

The project was divided into phases to organize the work and progressively build the platform from its foundation to its final refinement.

| Phase | Development focus | AI assistance and usage | Main deliverables |
|---|---|---|---|
| **Phase 0–1: Foundation and Security** | Project setup, authentication, role-based access control, and tenant isolation. | DeepSeek generated implementation suggestions and code for project structure, database architecture, authentication, authorization, and security-related features. Claude was used for review and feedback. | `README.md`, `DATABASE.md`, `SECURITY.md`, backend foundation. |
| **Phase 2–3A: Core Backend Features** | APIs, rules, alerts, incidents, recommendations, and real-time functionality. | DeepSeek assisted with generating entities, DTOs, services, controllers, business logic, and API functionality. Claude helped review implementation approaches and identify possible issues. | `API.md`, `ARCHITECTURE.md`, `docs/openapi.yaml`, backend modules. |
| **Phase 3B: Simulator** | Simulator assumptions, sensor behavior, and telemetry generation. | DeepSeek helped generate simulator logic, define sensor behavior, and troubleshoot integration with the backend. Claude provided additional review where needed. | Simulator implementation, updated `README.md`, `ARCHITECTURE.md`, `LIMITATIONS.md`. |
| **Phase 4: Frontend and User Workflows** | Roles, screens, workflows, and demo credentials. | Stitch was used to explore and generate visual design concepts for the Angular interface. DeepSeek assisted with generating Angular components and frontend implementation. Claude was used for review and improvement suggestions. | Angular frontend, user workflows, `HOW_TO_USE.md`. |
| **Phase 5: Testing and Quality** | Tests, load testing, responsive checks, and validation. | DeepSeek assisted with generating test scenarios and test code, investigating errors, and discussing edge cases. Claude was used to review code and testing approaches. | `TESTING.md`, test files, evidence in `docs/evidence/`. |
| **Phase 6: Deployment** | Docker, CI/CD, cloud deployment, HTTPS, rollback, and costs. | DeepSeek assisted with generating and understanding configuration, Docker setup, environment variables, and deployment troubleshooting. Claude was used for additional review when needed. | `DEPLOYMENT.md`, Docker configuration, deployment setup. |
| **Phase 7: Final Review and Refinement** | AI prompts, remaining gaps, documentation, and final polish. | DeepSeek assisted with final implementation and documentation refinements. Claude was used as a secondary reviewer to identify possible gaps and suggest improvements. | `AI_USAGE.md`, `LIMITATIONS.md`, updated `README.md`. |

---

## 3. Detailed Tool Usage

### 3.1 DeepSeek — Primary Code Generation Assistant

DeepSeek was the main AI tool used during development. It was involved throughout the project lifecycle.

Its assistance included:

**Planning and architecture**
- Breaking down the project into manageable development phases.
- Discussing backend and frontend architecture.
- Proposing database structures and entity relationships.
- Identifying dependencies between modules.

**Backend development**
- Generating NestJS modules and implementation code.
- Assisting with entities, DTOs, services, and controllers.
- Generating authentication and authorization logic.
- Discussing multi-tenant data isolation.
- Assisting with rules, alerts, incidents, and telemetry functionality.
- Troubleshooting TypeScript, NestJS, and TypeORM errors.

**Simulator development**
- Generating sensor simulation logic.
- Defining normal and abnormal telemetry scenarios.
- Assisting with simulator and backend integration.
- Troubleshooting execution and configuration issues.

**Frontend development**
- Generating Angular component and service implementations.
- Assisting with navigation and frontend structure.
- Helping integrate frontend screens with backend APIs.
- Troubleshooting frontend implementation issues.

**Testing, deployment, and documentation**
- Generating test scenarios and test code.
- Helping investigate errors and unexpected behavior.
- Assisting with Docker and deployment configuration.
- Drafting and improving technical documentation.

### 3.2 Claude — Code Review and Secondary Assistance

Claude was used as a secondary AI assistant, mainly to review and evaluate work produced during development.

Its usage included:
- Reviewing AI-generated code and implementation approaches.
- Identifying potential bugs, inconsistencies, and missing considerations.
- Suggesting improvements to code structure and readability.
- Reviewing architectural and security-related decisions.
- Providing feedback on testing approaches and documentation.

DeepSeek was the primary generation tool, while Claude complemented the process through review and additional feedback.

### 3.3 Stitch — Angular UI Design

Stitch was used specifically during frontend development to explore visual concepts and layouts for the Angular application.

The workflow involved:

1. Exploring the visual direction and layout of the application.
2. Generating UI design concepts and screen arrangements.
3. Reviewing the proposed layouts and selecting suitable ideas.
4. Using the selected designs as visual references during Angular development.
5. Adapting the designs to the application's actual components, navigation, roles, and functionality.

Stitch supported the visual design process rather than the backend architecture or business logic.

---

## 4. Development Approach and Time Constraints

The project was developed under a strict time constraint. As a result, the development approach involved substantial AI assistance and rapid iteration.

Rather than manually implementing every feature from scratch, I frequently used DeepSeek to generate code and implementation suggestions based on the required functionality. I then integrated the generated results into the project, ran the application, identified errors, and used further prompts to correct or refine the implementation.

This approach accelerated development but also meant that some parts were developed through a more AI-driven workflow than would be ideal in a longer project.

The main limitations of this approach were:

- Less manual implementation and deeper exploration of some technical details.
- Some generated code required corrections and adaptation to the existing project.
- Not every generated implementation received the same level of detailed review.
- Time constraints limited the opportunity for extensive refactoring and optimization.

Claude provided an additional review layer, but AI review does not guarantee that all bugs or design weaknesses were identified.

---

## 5. Human Contribution and Responsibility

Despite the extensive use of AI tools, the development process still required decisions and work on my part.

My responsibilities included:

- Defining the project scope and organizing the development phases.
- Describing requirements and prompting the AI tools.
- Choosing which generated suggestions and implementations to use.
- Integrating generated code across the backend, simulator, and frontend.
- Running the application and investigating implementation errors.
- Testing features and correcting issues where possible.
- Making decisions about the final architecture and implementation.
- Maintaining the project documentation and recording known limitations.

AI tools accelerated implementation, but the generated results still needed to be integrated into a functioning application.

---

## 6. AI Usage Summary

| Tool | Main responsibility | Phases |
|---|---|---|
| **DeepSeek** | Primary code generation, technical guidance, implementation assistance, debugging, and documentation. | Phases 0–1 through 7 |
| **Claude** | Secondary code review, feedback, issue identification, and improvement suggestions. | Throughout development |
| **Stitch** | UI design exploration and visual layout concepts for Angular. | Phase 4 |

**Final note:** AgriSense was developed using an AI-assisted, iterative workflow, with DeepSeek as the primary generation tool, Claude as a secondary reviewer, and Stitch for frontend design exploration. The strict time limit resulted in substantial reliance on AI-generated implementations, commonly described as vibe coding. The project represents an effort to integrate, adapt, test, and document these implementations into a working application.