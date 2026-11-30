// Who is asking, and what may they do. The role always comes from the session
// (set at signin / signup), never from the request body — the client is not trusted.
//
//   401 = nobody is signed in
//   403 = signed in, but this role may not do it

export const ROLES = {
  FACULTY: "FACULTY",
  STUDENT: "STUDENT",
  ADMIN: "ADMIN",
};

// The only roles a person may pick for themselves at signup.
export const SIGNUP_ROLES = [ROLES.FACULTY, ROLES.STUDENT];

export const currentUserOf = (req) => req.session["currentUser"];

export const isFaculty = (user) => user?.role === ROLES.FACULTY;

export function requireSignedIn(req, res, next) {
  if (!currentUserOf(req)) {
    res.status(401).json({ message: "You must be signed in" });
    return;
  }
  next();
}

// Middleware factory: app.post(path, requireRole("FACULTY"), handler)
export function requireRole(...roles) {
  return (req, res, next) => {
    const user = currentUserOf(req);
    if (!user) {
      res.status(401).json({ message: "You must be signed in" });
      return;
    }
    if (!roles.includes(user.role)) {
      res.status(403).json({ message: `Only ${roles.join(" / ")} can do this` });
      return;
    }
    next();
  };
}

export const requireFaculty = requireRole(ROLES.FACULTY);
export const requireAdmin = requireRole(ROLES.ADMIN);
