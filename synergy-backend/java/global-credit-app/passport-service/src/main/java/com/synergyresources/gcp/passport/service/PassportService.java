package com.synergyresources.gcp.passport.service;

import com.synergyresources.gcp.passport.api.Dto;
import com.synergyresources.gcp.passport.model.Passport;
import com.synergyresources.gcp.passport.model.PassportPlaidConnection;
import com.synergyresources.gcp.passport.model.PassportSource;
import com.synergyresources.gcp.passport.model.SurepassCreditReport;
import com.synergyresources.gcp.passport.model.CrsCreditReport;
import com.synergyresources.gcp.passport.model.NormalizedEvidence;
import com.synergyresources.gcp.passport.model.EntrustVerification;
import com.synergyresources.gcp.passport.repo.PassportRepo;
import com.synergyresources.gcp.passport.repo.PassportSourceRepo;
import com.synergyresources.gcp.passport.repo.PassportPlaidConnectionRepo;
import com.synergyresources.gcp.passport.repo.SurepassCreditReportRepo;
import com.synergyresources.gcp.passport.repo.CrsCreditReportRepo;
import com.synergyresources.gcp.passport.repo.NormalizedEvidenceRepo;
import com.synergyresources.gcp.passport.repo.EntrustVerificationRepo;
import com.synergyresources.gcp.passport.plaid.PlaidFinancialSnapshotService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.UUID;
import java.util.List;
import java.util.Objects;
import java.time.Instant;
import java.util.Optional;
import java.time.Duration;

@Service
public class PassportService {
  private final PassportRepo passportRepo;
  private final PassportSourceRepo sourceRepo;
  private final PlaidFinancialSnapshotService plaidSnapshotService;
  private final PassportPlaidConnectionRepo passportPlaidConnectionRepo;
  private final SurepassCreditReportRepo surepassReportRepo;
  private final CrsCreditReportRepo crsCreditReportRepo;
  private final NormalizedEvidenceRepo normalizedEvidenceRepo;
  private final PassportOutputService passportOutputService;
  private final boolean sandboxIdentityPolicy;
  private final EntrustVerificationRepo entrustVerificationRepo;

  public PassportService(
      PassportRepo passportRepo,
      PassportSourceRepo sourceRepo,
      PlaidFinancialSnapshotService plaidSnapshotService,
      PassportPlaidConnectionRepo passportPlaidConnectionRepo,
      SurepassCreditReportRepo surepassReportRepo,
      CrsCreditReportRepo crsCreditReportRepo,
      NormalizedEvidenceRepo normalizedEvidenceRepo,
      PassportOutputService passportOutputService,
      EntrustVerificationRepo entrustVerificationRepo,
      @Value("${gcp.pilot.sandbox-identity-policy:true}") boolean sandboxIdentityPolicy
  ) {
    this.passportRepo = passportRepo;
    this.sourceRepo = sourceRepo;
    this.plaidSnapshotService = plaidSnapshotService;
    this.passportPlaidConnectionRepo = passportPlaidConnectionRepo;
    this.surepassReportRepo = surepassReportRepo;
    this.crsCreditReportRepo = crsCreditReportRepo;
    this.normalizedEvidenceRepo = normalizedEvidenceRepo;
    this.passportOutputService = passportOutputService;
    this.entrustVerificationRepo = entrustVerificationRepo;
    this.sandboxIdentityPolicy = sandboxIdentityPolicy;
  }

  @Transactional
  public Dto.InitResponse init(UUID userId, Dto.InitRequest req) {
    Passport supersededPassport = null;
    if (req.supersedesPassportId != null) {
      supersededPassport = passportRepo.findByIdAndUserId(req.supersedesPassportId, userId)
          .orElseThrow(() -> new IllegalArgumentException(
              "Superseded passport was not found for the current borrower"
          ));
    }
    Passport p = new Passport();
    p.setUserId(userId);
    p.setPurpose(req.purpose);
    p.setOriginCountry(req.originCountry);
    p.setDestCountry(req.destCountry);
    p.setResidenceCountry(
        req.residenceCountry == null || req.residenceCountry.isBlank()
            ? req.originCountry : req.residenceCountry
    );
    p.setFullName(req.fullName);
    p.setDob(req.dob);
    p.setSupersedesPassportId(req.supersedesPassportId);
    p.setCurrentSection(supersededPassport == null ? "PURPOSE" : "OVERVIEW");
    if (supersededPassport != null) {
      p.setCountryHistoryJson(supersededPassport.getCountryHistoryJson());
      p.setIdentityStatus(supersededPassport.getIdentityStatus());
      p.setIdentityCompletedAt(supersededPassport.getIdentityCompletedAt());
      p.setIdentityVerifiedName(supersededPassport.getIdentityVerifiedName());
      p.setIdentityVerifiedDob(supersededPassport.getIdentityVerifiedDob());
    }
    p.setStatus("IN_PROGRESS");
    passportRepo.saveAndFlush(p);

    if (supersededPassport != null) {
      List<PassportPlaidConnection> carriedConnections =
          passportPlaidConnectionRepo
              .findAllByBorrowerIdAndPassportIdAndActiveTrue(
                  userId, supersededPassport.getId()
              )
              .stream()
              .map(previous -> {
                PassportPlaidConnection carried = new PassportPlaidConnection();
                carried.setBorrowerId(userId);
                carried.setPassportId(p.getId());
                carried.setPlaidConnectionId(previous.getPlaidConnectionId());
                carried.setConsentVersion(previous.getConsentVersion());
                carried.setConsentedAt(previous.getConsentedAt());
                carried.setActive(true);
                return carried;
              })
              .toList();
      passportPlaidConnectionRepo.saveAll(carriedConnections);

      List<SurepassCreditReport> carriedCreditReports = latestSuccessfulCreditBatch(
          surepassReportRepo.findByBorrowerIdAndPassportIdOrderByCreatedAtDesc(
              userId, supersededPassport.getId()
          )
      ).stream().map(previous -> {
        SurepassCreditReport carried = new SurepassCreditReport();
        carried.setBorrowerId(userId);
        carried.setPassportId(p.getId());
        carried.setBureau(previous.getBureau());
        carried.setProviderReference(previous.getProviderReference());
        carried.setCreditScore(previous.getCreditScore());
        carried.setNormalizedReport(previous.getNormalizedReport());
        carried.setConsentVersion(previous.getConsentVersion());
        carried.setConsentedAt(previous.getConsentedAt());
        carried.setStatus("SUCCESS");
        carried.setDocumentStorageKey(previous.getDocumentStorageKey());
        carried.setDocumentContentType(previous.getDocumentContentType());
        carried.setDocumentSha256(previous.getDocumentSha256());
        carried.setDocumentSizeBytes(previous.getDocumentSizeBytes());
        carried.setInheritedFromReportId(previous.getId());
        return carried;
      }).toList();
      surepassReportRepo.saveAll(carriedCreditReports);

      carryDestinationCredit(userId, supersededPassport.getId(), p.getId());
    }

    return new Dto.InitResponse(p.getId(), p.getStatus());
  }

  private void carryDestinationCredit(UUID borrowerId, UUID sourcePassportId, UUID draftPassportId) {
    boolean alreadyCarried = List.of("EQUIFAX", "EXPERIAN", "TRANSUNION").stream()
        .anyMatch(bureau -> crsCreditReportRepo
            .findFirstByBorrowerIdAndPassportIdAndBureauAndStatusOrderByCreatedAtDesc(
                borrowerId, draftPassportId, bureau, "SUCCESS"
            ).isPresent());
    if (alreadyCarried) return;

    List<CrsCreditReport> carriedReports = List.of("EQUIFAX", "EXPERIAN", "TRANSUNION")
        .stream()
        .map(bureau -> crsCreditReportRepo
            .findFirstByBorrowerIdAndPassportIdAndBureauAndStatusOrderByCreatedAtDesc(
                borrowerId, sourcePassportId, bureau, "SUCCESS"
            ))
        .flatMap(Optional::stream)
        .map(previous -> {
          CrsCreditReport carried = new CrsCreditReport();
          carried.setBorrowerId(borrowerId);
          carried.setPassportId(draftPassportId);
          carried.setBureau(previous.getBureau());
          carried.setProviderReference(previous.getProviderReference());
          carried.setRequestId(previous.getRequestId());
          carried.setCreditScore(previous.getCreditScore());
          carried.setNormalizedReport(previous.getNormalizedReport());
          carried.setConsentVersion(previous.getConsentVersion());
          carried.setConsentedAt(previous.getConsentedAt());
          carried.setDataMode(previous.getDataMode());
          carried.setPermissiblePurpose(previous.getPermissiblePurpose());
          carried.setInquiryType(previous.getInquiryType());
          carried.setStatus("SUCCESS");
          return carried;
        })
        .toList();
    crsCreditReportRepo.saveAll(carriedReports);

    var carriedReferences = carriedReports.stream()
        .map(CrsCreditReport::getProviderReference)
        .filter(Objects::nonNull)
        .collect(java.util.stream.Collectors.toSet());
    List<NormalizedEvidence> carriedEvidence = normalizedEvidenceRepo
        .findByBorrowerIdAndPassportIdOrderByCreatedAtDesc(borrowerId, sourcePassportId)
        .stream()
        .filter(item -> "CREDIT".equals(item.getDomain()))
        .filter(item -> "US".equalsIgnoreCase(item.getCountryCode()))
        .filter(item -> carriedReferences.contains(item.getProviderReference()))
        .map(previous -> {
          NormalizedEvidence carried = new NormalizedEvidence();
          carried.setBorrowerId(borrowerId);
          carried.setPassportId(draftPassportId);
          carried.setDomain(previous.getDomain());
          carried.setCountryCode(previous.getCountryCode());
          carried.setProvider(previous.getProvider());
          carried.setSourceSystem(previous.getSourceSystem());
          carried.setProviderReference(previous.getProviderReference());
          carried.setSchemaVersion(previous.getSchemaVersion());
          carried.setAdapterId(previous.getAdapterId());
          carried.setAdapterVersion(previous.getAdapterVersion());
          carried.setCompletenessPercent(previous.getCompletenessPercent());
          carried.setPayload(previous.getPayload());
          carried.setRetrievedAt(previous.getRetrievedAt());
          return carried;
        })
        .toList();
    normalizedEvidenceRepo.saveAll(carriedEvidence);
  }

  /**
   * Multi-bureau responses are currently persisted as one row per bureau. The rows from one
   * provider request are written together, while a later request can represent a different
   * consumer. Carry forward only the newest request batch, not all historical rows and not only
   * its final row. A five-second boundary safely groups the atomic provider write without merging
   * separate imports.
   */
  private List<SurepassCreditReport> latestSuccessfulCreditBatch(
      List<SurepassCreditReport> reports
  ) {
    Optional<SurepassCreditReport> latest = reports.stream()
        .filter(report -> "SUCCESS".equals(report.getStatus()))
        .filter(report -> report.getCreatedAt() != null)
        .findFirst();
    if (latest.isEmpty()) return List.of();

    SurepassCreditReport anchor = latest.get();
    return reports.stream()
        .filter(report -> "SUCCESS".equals(report.getStatus()))
        .filter(report -> Objects.equals(anchor.getConsentVersion(), report.getConsentVersion()))
        .filter(report -> report.getCreatedAt() != null)
        .filter(report -> Duration.between(report.getCreatedAt(), anchor.getCreatedAt()).abs()
            .compareTo(Duration.ofSeconds(5)) <= 0)
        .toList();
  }

  @Transactional
  public Dto.InitResponse getOrCreateUpdateDraft(UUID userId, UUID sourcePassportId) {
    Passport source = passportRepo.findByIdAndUserId(sourcePassportId, userId)
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));

    return passportRepo
        .findFirstByUserIdAndSupersedesPassportIdAndStatusOrderByCreatedAtDesc(
            userId, sourcePassportId, "IN_PROGRESS"
        )
        .map(existing -> {
          carryDestinationCredit(userId, sourcePassportId, existing.getId());
          return new Dto.InitResponse(existing.getId(), existing.getStatus());
        })
        .orElseGet(() -> {
          Dto.InitRequest request = new Dto.InitRequest();
          request.purpose = source.getPurpose();
          request.originCountry = source.getOriginCountry();
          request.destCountry = source.getDestCountry();
          request.residenceCountry = source.getResidenceCountry();
          request.fullName = source.getFullName();
          request.dob = source.getDob();
          request.supersedesPassportId = source.getId();
          return init(userId, request);
        });
  }

  @Transactional
  public Dto.PassportView updateDraft(UUID userId, UUID passportId, Dto.UpdateDraftRequest request) {
    Passport passport = passportRepo.findByIdAndUserId(passportId, userId)
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));
    if (!"IN_PROGRESS".equals(passport.getStatus()) && !"DRAFT".equals(passport.getStatus())) {
      throw new IllegalStateException("Published passports cannot be edited. Start an update first.");
    }
    boolean identityChanged = !sameIdentityName(
        passport.getFullName(), request.fullName
    ) || !Objects.equals(passport.getDob(), request.dob)
        || (request.residenceCountry != null
            && !request.residenceCountry.isBlank()
            && !Objects.equals(passport.getResidenceCountry(), request.residenceCountry));
    passport.setPurpose(request.purpose);
    passport.setOriginCountry(request.originCountry);
    passport.setDestCountry(request.destCountry);
    passport.setResidenceCountry(
        request.residenceCountry == null || request.residenceCountry.isBlank()
            ? passport.getResidenceCountry() : request.residenceCountry
    );
    passport.setFullName(request.fullName.trim());
    passport.setDob(request.dob);
    if (request.currentSection != null && !request.currentSection.isBlank()) {
      passport.setCurrentSection(validSection(request.currentSection));
    }
    if (identityChanged) {
      entrustVerificationRepo
          .findFirstByBorrowerIdAndPassportIdOrderByCreatedAtDesc(userId, passportId)
          .ifPresent(verification -> {
            verification.setStatus("SUPERSEDED");
            verification.setCompletedAt(Instant.now());
            entrustVerificationRepo.save(verification);
          });
      passport.setIdentityStatus("REQUIRES_REVERIFICATION");
      passport.setIdentityCompletedAt(null);
      passport.setIdentityVerifiedName(null);
      passport.setIdentityVerifiedDob(null);
    }
    passportRepo.saveAndFlush(passport);
    return view(userId, passport);
  }

  @Transactional(readOnly = true)
  public List<CountryHistory.Entry> countryHistory(UUID borrowerId, UUID passportId) {
    var passport = passportRepo.findByIdAndUserId(passportId, borrowerId)
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));
    return CountryHistory.decode(passport.getCountryHistoryJson());
  }

  @Transactional
  public List<CountryHistory.Entry> saveCountryHistory(UUID borrowerId, UUID passportId, List<CountryHistory.Entry> entries) {
    var passport = passportRepo.findByIdAndUserId(passportId, borrowerId)
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));
    if (!"DRAFT".equals(passport.getStatus()) && !"IN_PROGRESS".equals(passport.getStatus()))
      throw new IllegalStateException("Start an update before editing country history");
    var validated = CountryHistory.validate(entries);
    passport.setCountryHistoryJson(CountryHistory.encode(validated));
    passportRepo.saveAndFlush(passport);
    return validated;
  }

  private boolean sameIdentityName(String verified, String current) {
    if (verified == null || current == null) return false;
    return verified.trim().replaceAll("\\s+", " ")
        .equalsIgnoreCase(current.trim().replaceAll("\\s+", " "));
  }

  private String validSection(String section) {
    return switch (section.toUpperCase()) {
      case "PURPOSE", "IDENTITY", "FINANCIAL", "REVIEW", "OVERVIEW" -> section.toUpperCase();
      default -> throw new IllegalArgumentException("Unknown passport section");
    };
  }

  @Transactional
  public void cancelUpdate(UUID userId, UUID passportId) {
    Passport passport = passportRepo.findByIdAndUserId(passportId, userId)
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));
    if (!"IN_PROGRESS".equals(passport.getStatus()) && !"DRAFT".equals(passport.getStatus())) {
      throw new IllegalStateException("Only an unfinished update can be discarded");
    }
    passport.setStatus("CANCELLED");
    passportRepo.save(passport);
  }

  @Transactional(readOnly = true)
  public Dto.PassportView latest(UUID userId) {
    return passportRepo.findFirstByUserIdOrderByUpdatedAtDesc(userId)
        .map(passport -> view(userId, passport))
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));
  }

  @Transactional(readOnly = true)
  public Dto.PassportView get(UUID userId, UUID passportId) {
    return passportRepo.findByIdAndUserId(passportId, userId)
        .map(passport -> view(userId, passport))
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));
  }

  @Transactional(readOnly = true)
  public List<Dto.PassportView> history(UUID userId) {
    return passportRepo.findAllByUserIdOrderByUpdatedAtDesc(userId)
        .stream()
        .map(passport -> view(userId, passport))
        .toList();
  }

  private Dto.PassportView view(UUID userId, Passport passport) {
    UUID passportId = passport.getId();
    return new Dto.PassportView(
        passportId,
        passport.getStatus(),
        passport.getPurpose(),
        passport.getOriginCountry(),
        passport.getDestCountry(),
        passport.getResidenceCountry(),
        passport.getFullName(),
        passport.getDob(),
        passport.getSupersedesPassportId(),
        passport.getIdentityStatus(),
        passport.getIdentityCompletedAt(),
        passport.getCurrentSection(),
        passportPlaidConnectionRepo.existsByBorrowerIdAndPassportIdAndActiveTrue(
            userId, passportId
        ),
        surepassReportRepo.existsByBorrowerIdAndPassportIdAndStatus(
            userId, passportId, "SUCCESS"
        ),
        passport.getCreatedAt(),
        passport.getUpdatedAt()
    );
  }

  @Transactional
  public void connectSources(UUID userId, UUID passportId, Dto.SourceConnectRequest req) {
    Passport p = passportRepo.findByIdAndUserId(passportId, userId)
      .orElseThrow(() -> new IllegalArgumentException("Passport not found"));

    for (String s : req.sources) {
      PassportSource ps = new PassportSource();
      ps.setPassportId(p.getId());
      ps.setSourceType(s);
      ps.setConnected(true);
      sourceRepo.save(ps);
    }
    p.setStatus("IN_PROGRESS");
    passportRepo.save(p);
  }

  @Transactional
  public PassportOutputService.View generate(UUID userId, UUID passportId) {
    Passport p = passportRepo.findByIdAndUserId(passportId, userId)
      .orElseThrow(() -> new IllegalArgumentException("Passport not found"));

    boolean hasPlaid = passportPlaidConnectionRepo
        .existsByBorrowerIdAndPassportIdAndActiveTrue(userId, passportId);
    boolean hasSurepass = surepassReportRepo.existsByBorrowerIdAndPassportIdAndStatus(
        userId, passportId, "SUCCESS"
    );
    if (!hasPlaid && !hasSurepass) {
      throw new IllegalStateException(
          "Connect at least one successful data source to this passport before generating it"
      );
    }
    Optional<EntrustVerification> entrust =
        effectiveVerification(userId, p);
    if (!identityCanPublish(entrust, p.getIdentityStatus())) {
      throw new IllegalStateException(
          sandboxIdentityPolicy
              ? "Record the Entrust sandbox submission before publishing this passport"
              : "Entrust approval is required before publishing this passport"
      );
    }

    plaidSnapshotService.createIfPlaidConnected(userId, passportId);
    var output = passportOutputService.create(
        userId, p, sandboxIdentityPolicy, entrust.orElse(null)
    );
    p.setCurrentSection("OVERVIEW");
    p.setStatus("ACTIVE");
    passportRepo.save(p);
    return PassportOutputService.View.from(output);
  }

  private boolean identityCanPublish(
      Optional<EntrustVerification> verification,
      String passportStatus
  ) {
    if (sandboxIdentityPolicy) {
      return verification
          .map(value -> "APPROVED".equals(value.getStatus())
              || "DECLINED".equals(value.getStatus()))
          .orElse(false);
    }
    return verification.map(value -> "APPROVED".equals(value.getStatus())).orElse(false)
        && "ENTRUST_APPROVED".equals(passportStatus);
  }

  private Optional<EntrustVerification> effectiveVerification(UUID userId, Passport passport) {
    // Follow only borrower-owned, identity-compatible versions. Detect cycles
    // rather than invalidating identity after an arbitrary number of updates.
    var visited = new java.util.HashSet<UUID>();
    Passport cursor = passport;
    while (cursor.getId() != null && visited.add(cursor.getId())) {
      var current = entrustVerificationRepo
          .findFirstByBorrowerIdAndPassportIdOrderByCreatedAtDesc(userId, cursor.getId());
      // A newer recorded run takes precedence, even if it cannot yet publish.
      if (current.isPresent()) return current;
      if (cursor.getSupersedesPassportId() == null
          || "REQUIRES_REVERIFICATION".equals(cursor.getIdentityStatus())) {
        return Optional.empty();
      }
      var parent = passportRepo.findByIdAndUserId(cursor.getSupersedesPassportId(), userId);
      if (parent.isEmpty()) return Optional.empty();
      Passport previous = parent.get();
      if (!sameIdentityName(previous.getFullName(), cursor.getFullName())
          || !Objects.equals(previous.getDob(), cursor.getDob())
          || !Objects.equals(previous.getResidenceCountry(), cursor.getResidenceCountry())) {
        return Optional.empty();
      }
      cursor = previous;
    }
    return Optional.empty();
  }

  @Transactional(readOnly = true)
  public PassportOutputService.View output(UUID userId, UUID passportId) {
    passportRepo.findByIdAndUserId(passportId, userId)
        .orElseThrow(() -> new IllegalArgumentException("Passport not found"));
    return PassportOutputService.View.from(passportOutputService.latest(userId, passportId));
  }
}
