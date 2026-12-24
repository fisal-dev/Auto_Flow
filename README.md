<p align="center"><img src="docs/logo.png" alt="AutoFlow" width="360"></p>

# AutoFlow

Book a car or bike service at a garage, and follow the job until it is ready.

The garages and people in the sample data are made up.

**Live:** https://auto-flow-810.pages.dev
**Case study:** [docs/CASE-STUDY.md](docs/CASE-STUDY.md)

![Home page](docs/screenshots/home.jpg)

## Try it

Open the sign-in page and press **Try as a customer**, or switch to the garage owner from the bar at the top. Everyone shares the demo accounts, and the data resets once a day.

## What it does

**For customers**
- Pick a garage, a service and a time.
- Or tap a part of a 3D car to book the service for it.
- Follow the job: requested, accepted, in progress, done, paid.
- Approve or decline extra work, with the garage's photo of the problem.
- See past service and a reminder six months after the last engine service.
- Rate a garage after a paid job.

**For garages**
- A desk that shows today's jobs by stage.
- Walk-in bookings and a walk-in code customers can scan.
- Ask the customer before doing extra work.
- Record cash, or take online payment through Razorpay (test mode only).
- Owners can edit services and prices and add managers.

**For the admin**
- Approve or reject new garages.

## Screens

| Booking | Garage desk |
|---|---|
| ![A booking with a question from the garage](docs/screenshots/booking.jpg) | ![The garage desk](docs/screenshots/desk.jpg) |

| Garages | Tap a part |
|---|---|
| ![List of garages](docs/screenshots/garages.jpg) | ![3D car with service parts](docs/screenshots/services.jpg) |

## Built with

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS, React Router, three.js |
| Backend | Node.js, Express 4, Mongoose 9, MongoDB Atlas |
| Payments and email | Razorpay (test mode), Gmail, Brevo or SMTP |
| Hosting | Cloudflare Pages (site), Render (API) |

## Run it locally

You need Node.js 20 or newer and a MongoDB database (a free Atlas cluster works).

```bash
npm install
npm run install-all
cp backend/.env.example backend/.env    # then fill it in
npm run dev
```

The site runs at http://localhost:8080 and the API at http://localhost:3000/api/v1.

To make yourself an admin, sign up on the site, then run this in `backend`:

```bash
node scripts/make-admin.js you@example.com
```

## Settings

`backend/.env` (see `backend/.env.example`):

| Name | Needed for |
|---|---|
| `MONGODB_URI` | The database. Required. |
| `PORT` | Set to `3000` for local use. |
| `FRONTEND_URL` | The site's address, so the API accepts its requests. |
| `GMAIL_SCRIPT_URL` and `GMAIL_SCRIPT_SECRET`, or `BREVO_API_KEY`, or `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS` | Password reset, booking and garage approval emails. |
| `EMAIL_FROM` | The sender address, for Brevo and SMTP. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Online payment. Test keys only (`rzp_test_`). |
| `RAZORPAY_WEBHOOK_SECRET` | Optional, for the payment webhook on a deployed API. |

For a deployed site, set `VITE_API_BASE_URL` to the API address when building the frontend.

Never commit `.env` files.

## Tests

In `backend`:

- `npm test` runs the API tests. Set `MONGODB_TEST_URI` to a throwaway database with "test" in its name first.
- `npm run test:atlas` runs them against your Atlas cluster.

## Credits

3D car model: "Car Concept" by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed for this project.

## Contact

Fisal Khan · fisalkhan.dev@gmail.com · https://www.linkedin.com/in/fisalkhan/
